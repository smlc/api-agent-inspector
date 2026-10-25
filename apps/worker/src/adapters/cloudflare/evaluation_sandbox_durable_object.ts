import { SANDBOX_CONTAINER_INSTANCE } from "@api-agent-inspector/execution";
import type {
  Artifact,
  CreateEnvironmentInput,
  ExecOptions,
  ExecResult,
  OutboundCredentialTarget,
  SandboxInstanceType,
} from "@api-agent-inspector/execution";
import type { CredentialInjectionTarget } from "@api-agent-inspector/shared";
import { Files } from "@cloudflare/sandbox";
import { DurableObject } from "cloudflare:workers";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

const WORKSPACE = "/workspace";
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;
const ENVIRONMENT_SECRET_KEY_PREFIX = "injected-environment-secret:";
const OUTBOUND_CREDENTIAL_KEY_PREFIX = "outbound-credential:";
const STARTUP_POLICY_KEY = "sandbox-startup-policy";
const EGRESS_CA_PATH = "/etc/cloudflare/certs/cloudflare-containers-ca.crt";
const EGRESS_CA_TRUST_TIMEOUT_SECONDS = 120;
const EGRESS_CA_WAIT_ATTEMPTS = 20;
const EGRESS_CA_WAIT_INTERVAL_SECONDS = 0.5;

interface SandboxStartupPolicy {
  allowInternet: boolean;
  allowedHosts: string[];
  instance: SandboxInstanceType;
  outboundCredentials: OutboundCredentialTarget[];
}

interface OutboundCredentialRule extends OutboundCredentialTarget {
  value: string;
}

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

const blocksEgress = (policy: SandboxStartupPolicy): boolean =>
  policy.allowedHosts.length > 0 || policy.outboundCredentials.length > 0;

export class EvaluationSandboxDurableObject extends DurableObject<CloudflareEvaluationWorkerEnvironment> {
  private readonly container: Container;
  private readonly files: Files;
  private startPromise: Promise<void> | null = null;
  private policy: SandboxStartupPolicy | null = null;
  private trustedEgressCertificate = false;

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
    const policy = this.startupPolicyFor(input);
    this.policy = policy;
    await this.ctx.storage.put(STARTUP_POLICY_KEY, policy);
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
    const stored = await Promise.all([
      this.ctx.storage.list({ prefix: ENVIRONMENT_SECRET_KEY_PREFIX }),
      this.ctx.storage.list({ prefix: OUTBOUND_CREDENTIAL_KEY_PREFIX }),
    ]);
    await Promise.all(
      stored.flatMap((entries) =>
        [...entries.keys()].map((key) => this.ctx.storage.delete(key)),
      ),
    );
    await this.ctx.storage.delete(STARTUP_POLICY_KEY);
    this.policy = null;
    this.trustedEgressCertificate = false;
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
      await this.ctx.storage.put(
        `${OUTBOUND_CREDENTIAL_KEY_PREFIX}${target.host}`,
        {
          host: target.host,
          header: target.header,
          ...(target.prefix === undefined ? {} : { prefix: target.prefix }),
          value: secretValue,
        } satisfies OutboundCredentialRule,
      );
      const policy = await this.trackOutboundCredential(target);
      await this.registerEgressIntercepts(policy);
      await this.ensureEgressCertificate(policy);
      return;
    }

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
    if (target.kind === "outbound_header") {
      await this.ctx.storage.delete(
        `${OUTBOUND_CREDENTIAL_KEY_PREFIX}${target.host}`,
      );
      await this.registerEgressIntercepts(await this.startupPolicy());
      return;
    }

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

  private startupPolicyFor(
    input: CreateEnvironmentInput,
  ): SandboxStartupPolicy {
    return {
      allowInternet: input.allowInternet ?? false,
      allowedHosts: [...new Set(input.allowedHosts ?? [])],
      instance: input.instance ?? SANDBOX_CONTAINER_INSTANCE,
      outboundCredentials: [...(input.outboundCredentials ?? [])],
    };
  }

  private async startupPolicy(): Promise<SandboxStartupPolicy> {
    if (this.policy !== null) {
      return this.policy;
    }
    const stored = await this.ctx.storage.get<Partial<SandboxStartupPolicy>>(
      STARTUP_POLICY_KEY,
    );
    this.policy = {
      allowInternet: stored?.allowInternet ?? false,
      allowedHosts: stored?.allowedHosts ?? [],
      instance: stored?.instance ?? SANDBOX_CONTAINER_INSTANCE,
      outboundCredentials: stored?.outboundCredentials ?? [],
    };
    return this.policy;
  }

  private async trackOutboundCredential(
    target: OutboundCredentialTarget,
  ): Promise<SandboxStartupPolicy> {
    const policy = await this.startupPolicy();
    if (policy.outboundCredentials.some((entry) => entry.host === target.host)) {
      return policy;
    }
    policy.outboundCredentials.push(target);
    await this.ctx.storage.put(STARTUP_POLICY_KEY, policy);
    return policy;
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

  private async outboundCredentialRules(): Promise<OutboundCredentialRule[]> {
    const stored = await this.ctx.storage.list<OutboundCredentialRule>({
      prefix: OUTBOUND_CREDENTIAL_KEY_PREFIX,
    });
    return [...stored.values()];
  }

  private async registerEgressIntercepts(
    policy: SandboxStartupPolicy,
  ): Promise<void> {
    const credentials = await this.outboundCredentialRules();
    const hosts = new Set<string>([
      ...policy.allowedHosts,
      ...policy.outboundCredentials.map((target) => target.host),
      ...credentials.map((credential) => credential.host),
    ]);
    if (hosts.size === 0) {
      return;
    }

    const gateway = this.ctx.exports.SandboxEgressGateway({
      props: {
        allowInternet: policy.allowInternet,
        allowedHosts: policy.allowedHosts,
        credentials,
      },
    });
    for (const host of hosts) {
      await this.container.interceptOutboundHttps(host, gateway);
    }
  }

  private async ensureEgressCertificate(
    policy: SandboxStartupPolicy,
  ): Promise<void> {
    if (!blocksEgress(policy) || this.trustedEgressCertificate) {
      return;
    }

    // The runtime CA appears once an HTTPS intercept is registered; wait for it
    // instead of racing the sidecar.
    const process = await this.container.exec([
      "sh",
      "-c",
      `for i in $(seq 1 ${EGRESS_CA_WAIT_ATTEMPTS}); do [ -f ${EGRESS_CA_PATH} ] && break; sleep ${EGRESS_CA_WAIT_INTERVAL_SECONDS}; done; timeout ${EGRESS_CA_TRUST_TIMEOUT_SECONDS} sh -c "cp ${EGRESS_CA_PATH} /usr/local/share/ca-certificates/cloudflare-containers-ca.crt && update-ca-certificates"`,
    ]);
    const output = await process.output();
    if (output.exitCode !== 0) {
      throw new Error("Failed to trust the sandbox egress CA certificate");
    }
    this.trustedEgressCertificate = true;
  }

  private async ensureRunning(policy?: SandboxStartupPolicy): Promise<void> {
    if (this.container.running) {
      await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
      return;
    }

    const effective = policy ?? (await this.startupPolicy());
    if (this.startPromise === null) {
      this.startPromise = this.startContainer(effective).finally(() => {
        this.startPromise = null;
      });
    }
    await this.startPromise;
  }

  private async startContainer(policy: SandboxStartupPolicy): Promise<void> {
    this.trustedEgressCertificate = false;
    await this.registerEgressIntercepts(policy);

    this.container.start({
      image: this.container.images.workspace,
      instance: policy.instance,
      enableInternet: policy.allowInternet,
    });
    await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS);
    await this.ensureEgressCertificate(policy);
  }
}
