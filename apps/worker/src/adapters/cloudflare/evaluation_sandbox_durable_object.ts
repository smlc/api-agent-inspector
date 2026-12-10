import type {
  Artifact,
  CreateEnvironmentInput,
  EgressRecord,
  EgressRecordsDrain,
  ExecOptions,
  ExecResult,
} from "@api-agent-inspector/execution";
import type { CredentialInjectionTarget } from "@api-agent-inspector/shared";
import { Files } from "@cloudflare/sandbox";
import { DurableObject } from "cloudflare:workers";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";
import { maxAttemptBudgetMs } from "../../run/execution_budget.js";
import { SandboxCredentialStore } from "./sandbox_credential_store.js";
import { SandboxEgress } from "./sandbox_egress.js";
import { SandboxEgressRecordStore } from "./sandbox_egress_record_store.js";
import {
  SandboxStartupPolicyStore,
  startupPolicyFrom,
  type SandboxStartupPolicy,
} from "./sandbox_startup_policy.js";
import { WORKSPACE, normalizeWorkspacePath } from "./sandbox_workspace_path.js";

const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000;

function assertOutboundHeaderTarget(target: CredentialInjectionTarget): void {
  if (target.kind !== "outbound_header") {
    throw new Error("Unsupported credential injection target");
  }
}

export class EvaluationSandboxDurableObject extends DurableObject<CloudflareEvaluationWorkerEnvironment> {
  private readonly container: Container;
  private readonly files: Files;
  private readonly policies: SandboxStartupPolicyStore;
  private readonly credentials: SandboxCredentialStore;
  private readonly egressRecords: SandboxEgressRecordStore;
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
    this.egressRecords = new SandboxEgressRecordStore(ctx.storage);
    this.egress = new SandboxEgress(
      this.container,
      this.credentials,
      (props) => this.ctx.exports.SandboxEgressGateway({ props }),
      ctx.id.toString(),
    );
    if (this.container.running) {
      void ctx.blockConcurrencyWhile(() =>
        this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS),
      );
    }
  }

  async create(input: CreateEnvironmentInput): Promise<void> {
    await this.ctx.storage.setAlarm(Date.now() + maxAttemptBudgetMs);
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
    const environmentVariables = { ...options.env };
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

  async recordEgressInteraction(
    record: EgressRecord,
  ): Promise<"recorded" | "capped"> {
    return this.egressRecords.append(record);
  }

  async drainEgressRecords(): Promise<EgressRecordsDrain> {
    return this.egressRecords.drain();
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
    await this.teardown();
    await this.ctx.storage.deleteAlarm();
  }

  async alarm(): Promise<void> {
    await this.teardown();
  }

  private async teardown(): Promise<void> {
    await this.credentials.clear();
    await this.policies.clear();
    await this.egressRecords.clear();
    this.egress.forgetCertificate();
    if (this.container.running) {
      await this.container.destroy();
    }
  }

  async injectSecret(
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void> {
    assertOutboundHeaderTarget(target);
    if (secretValue.length === 0) {
      throw new Error("Cannot inject an empty outbound credential");
    }
    await this.ensureRunning();

    await this.credentials.putOutboundRule({
      host: target.host,
      header: target.header,
      ...(target.prefix === undefined ? {} : { prefix: target.prefix }),
      value: secretValue,
    });
    const policy = await this.policies.trackOutboundCredential(target);
    await this.egress.register(policy);
    await this.egress.ensureTrusted(policy);
  }

  async clearSecret(target: CredentialInjectionTarget): Promise<void> {
    assertOutboundHeaderTarget(target);
    await this.credentials.deleteOutboundRule(target.host, target.header);
    await this.egress.register(await this.policies.load());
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
