import type {
  Artifact,
  CreateEnvironmentInput,
  ExecOptions,
  ExecResult,
} from "@api-agent-inspector/execution";
import type { CredentialInjectionTarget } from "@api-agent-inspector/shared";
import { Files } from "@cloudflare/sandbox";
import { DurableObject } from "cloudflare:workers";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

const WORKSPACE = "/workspace";
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const ENVIRONMENT_SECRET_KEY_PREFIX = "injected-environment-secret:";

// The sandbox image is ~3 GB, larger than the `lite` default (2 GB disk), so the
// container fails to start unless a larger instance is requested. `standard-1` is
// the smallest runtime-selectable instance whose disk holds the image.
export const SANDBOX_CONTAINER_INSTANCE = "standard-1";

const normalizeWorkspacePath = (path: string, allowRoot = false): string => {
  if (path.length === 0 || path.includes("\0")) {
    throw new Error("Invalid sandbox path");
  }

  const segments = path.startsWith("/") ? [] : ["workspace"];
  for (const segment of path.split("/")) {
    if (segment.length === 0 || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (segments.length <= 1) {
        throw new Error("Sandbox path is outside the workspace");
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  if (segments[0] !== "workspace" || (!allowRoot && segments.length === 1)) {
    throw new Error("Sandbox path is outside the workspace");
  }

  return `/${segments.join("/")}`;
};

export class EvaluationSandboxDurableObject extends DurableObject<CloudflareEvaluationWorkerEnvironment> {
  private readonly container: Container;
  private readonly files: Files;
  private startPromise: Promise<void> | null = null;

  constructor(
    ctx: DurableObjectState,
    env: CloudflareEvaluationWorkerEnvironment,
  ) {
    super(ctx, env);
    if (!ctx.container) {
      throw new Error("The sandbox container binding is not configured");
    }
    this.container = ctx.container;
    this.files = new Files(this.container);
    if (this.container.running) {
      void ctx.blockConcurrencyWhile(() =>
        this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS),
      );
    }
  }

  async create(input: CreateEnvironmentInput): Promise<void> {
    await this.ensureRunning(input.allowInternet ?? false);
    await this.files.mkdir(WORKSPACE, { recursive: true });
  }

  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    await this.ensureRunning();
    const resolvedPath = normalizeWorkspacePath(path);
    const parent = resolvedPath.slice(0, resolvedPath.lastIndexOf("/"));
    await this.files.mkdir(parent, { recursive: true });
    await this.files.writeFile(resolvedPath, content);
  }

  async readFile(path: string): Promise<Uint8Array> {
    await this.ensureRunning();
    const response = await this.files.readFile(normalizeWorkspacePath(path));
    return new Uint8Array(await response.arrayBuffer());
  }

  async exec(command: string, options: ExecOptions = {}): Promise<ExecResult> {
    await this.ensureRunning();
    const startedAt = performance.now();
    const commandArgs =
      options.timeoutMs === undefined
        ? ["sh", "-c", command]
        : [
            "timeout",
            "--kill-after=5s",
            `${Math.ceil(options.timeoutMs / 1000)}s`,
            "sh",
            "-c",
            command,
          ];
    const environmentVariables = {
      ...options.env,
      ...(await this.environmentSecrets()),
    };
    const process = await this.container.exec(commandArgs, {
      cwd: normalizeWorkspacePath(options.cwd ?? WORKSPACE, true),
      ...(Object.keys(environmentVariables).length === 0
        ? {}
        : { env: environmentVariables }),
    });
    const output = await process.output();

    return {
      exitCode: output.exitCode,
      stdout: new TextDecoder().decode(output.stdout),
      stderr: new TextDecoder().decode(output.stderr),
      durationMs: performance.now() - startedAt,
    };
  }

  async collectArtifacts(paths: ReadonlyArray<string>): Promise<Artifact[]> {
    await this.ensureRunning();
    return Promise.all(
      paths.map(async (path) => ({
        path,
        content: await this.readFile(path),
        contentType: "application/octet-stream",
      })),
    );
  }

  async destroy(): Promise<void> {
    const stored = await this.ctx.storage.list({
      prefix: ENVIRONMENT_SECRET_KEY_PREFIX,
    });
    await Promise.all(
      [...stored.keys()].map((key) => this.ctx.storage.delete(key)),
    );
    if (this.container.running) {
      await this.container.destroy();
    }
  }

  async injectSecret(
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void> {
    await this.ensureRunning();

    if (target.kind === "environment") {
      if (!/^[A-Z][A-Z0-9_]*$/.test(target.name)) {
        throw new Error("Invalid credential environment variable name");
      }
      await this.ctx.storage.put(
        `${ENVIRONMENT_SECRET_KEY_PREFIX}${target.name}`,
        secretValue,
      );
      return;
    }

    const path = normalizeWorkspacePath(target.path);
    const parent = path.slice(0, path.lastIndexOf("/"));
    await this.files.mkdir(parent, { recursive: true });
    await this.files.writeFile(path, secretValue);
    const chmodProcess = await this.container.exec(["chmod", "600", path]);
    const chmodOutput = await chmodProcess.output();
    if (chmodOutput.exitCode !== 0) {
      const removeProcess = await this.container.exec(["rm", "-f", "--", path]);
      await removeProcess.output();
      throw new Error(
        "Failed to apply restricted permissions to credential file",
      );
    }
  }

  async clearSecret(target: CredentialInjectionTarget): Promise<void> {
    if (target.kind === "environment") {
      await this.ctx.storage.delete(
        `${ENVIRONMENT_SECRET_KEY_PREFIX}${target.name}`,
      );
      return;
    }

    const path = normalizeWorkspacePath(target.path);
    if (!this.container.running) return;
    const removeProcess = await this.container.exec(["rm", "-f", "--", path]);
    const removeOutput = await removeProcess.output();
    if (removeOutput.exitCode !== 0) {
      throw new Error("Failed to remove credential file from sandbox");
    }
  }

  private async environmentSecrets(): Promise<Record<string, string>> {
    const stored = await this.ctx.storage.list<string>({
      prefix: ENVIRONMENT_SECRET_KEY_PREFIX,
    });
    return Object.fromEntries(
      [...stored.entries()].map(([key, value]) => [
        key.slice(ENVIRONMENT_SECRET_KEY_PREFIX.length),
        value,
      ]),
    );
  }

  private async ensureRunning(allowInternet = false): Promise<void> {
    if (this.container.running) {
      await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
      return;
    }

    if (this.startPromise === null) {
      this.startPromise = this.startContainer(allowInternet).finally(() => {
        this.startPromise = null;
      });
    }
    await this.startPromise;
  }

  private async startContainer(allowInternet: boolean): Promise<void> {
    this.container.start({
      image: this.container.images.workspace,
      instance: SANDBOX_CONTAINER_INSTANCE,
      enableInternet: allowInternet,
    });
    await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
  }
}
