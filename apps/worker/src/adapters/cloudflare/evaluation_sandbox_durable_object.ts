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
import { SandboxCredentialStore } from "./sandbox_credential_store.js";
import { SandboxEgress } from "./sandbox_egress.js";
import {
  SandboxStartupPolicyStore,
  startupPolicyFrom,
  type SandboxStartupPolicy,
} from "./sandbox_startup_policy.js";
import { WORKSPACE, normalizeWorkspacePath } from "./sandbox_workspace_path.js";

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

export class EvaluationSandboxDurableObject extends DurableObject<CloudflareEvaluationWorkerEnvironment> {
  private readonly container: Container;
  private readonly files: Files;
  private readonly policies: SandboxStartupPolicyStore;
  private readonly credentials: SandboxCredentialStore;
  private readonly egress: SandboxEgress;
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
    this.policies = new SandboxStartupPolicyStore(ctx.storage);
    this.credentials = new SandboxCredentialStore(ctx.storage);
    this.egress = new SandboxEgress(this.container, this.credentials, (props) =>
      this.ctx.exports.SandboxEgressGateway({ props }),
    );
    if (this.container.running) {
      void ctx.blockConcurrencyWhile(() =>
        this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS),
      );
    }
  }

  async create(input: CreateEnvironmentInput): Promise<void> {
    const policy = startupPolicyFrom(input);
    await this.policies.save(policy);
    await this.ensureRunning(policy);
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
      ...(await this.credentials.environmentSecrets()),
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
    await this.credentials.clear();
    await this.policies.clear();
    this.egress.forgetCertificate();
    if (this.container.running) {
      await this.container.destroy();
    }
  }

  async injectSecret(
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void> {
    await this.ensureRunning();

    if (target.kind === "outbound_header") {
      if (secretValue.length === 0) {
        throw new Error("Cannot inject an empty outbound credential");
      }
      await this.credentials.putOutboundRule({
        host: target.host,
        header: target.header,
        ...(target.prefix === undefined ? {} : { prefix: target.prefix }),
        value: secretValue,
      });
      const policy = await this.policies.trackOutboundCredential(target);
      await this.egress.register(policy);
      await this.egress.ensureTrusted(policy);
      return;
    }

    if (target.kind === "environment") {
      if (!/^[A-Z][A-Z0-9_]*$/.test(target.name)) {
        throw new Error("Invalid credential environment variable name");
      }
      await this.credentials.putEnvironmentSecret(target.name, secretValue);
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
    if (target.kind === "outbound_header") {
      await this.credentials.deleteOutboundRule(target.host);
      await this.egress.register(await this.policies.load());
      return;
    }

    if (target.kind === "environment") {
      await this.credentials.deleteEnvironmentSecret(target.name);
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

  private async ensureRunning(policy?: SandboxStartupPolicy): Promise<void> {
    if (this.container.running) {
      await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
      return;
    }

    const effective = policy ?? (await this.policies.load());
    if (this.startPromise === null) {
      this.startPromise = this.startContainer(effective).finally(() => {
        this.startPromise = null;
      });
    }
    await this.startPromise;
  }

  private async startContainer(policy: SandboxStartupPolicy): Promise<void> {
    this.egress.forgetCertificate();
    await this.egress.register(policy);

    this.container.start({
      image: this.container.images.workspace,
      instance: policy.instance,
      enableInternet: policy.allowInternet,
    });
    await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    await this.egress.ensureTrusted(policy);
  }
}
