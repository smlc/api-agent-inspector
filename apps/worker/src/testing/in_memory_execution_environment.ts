import { SandboxResourceLimitsError } from "@api-agent-inspector/execution";
import type {
  Artifact,
  CreateEnvironmentInput,
  EgressRecord,
  EgressRecordsDrain,
  EnvironmentHandle,
  ExecOptions,
  ExecResult,
  ExecutionEnvironment,
  OutboundCredentialTarget,
  SandboxResourceRequest,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import {
  credentialInjectionTargetKey,
  type CredentialInjectionTarget,
} from "@api-agent-inspector/shared";

export interface WriteRecording {
  path: string;
  content: string;
}

export interface ExecRecording {
  command: string;
  options: ExecOptions | undefined;
}

const defaultExecResult: ExecResult = {
  exitCode: 0,
  stdout: "",
  stderr: "",
  durationMs: 0,
};

export class InMemoryExecutionEnvironment
  implements ExecutionEnvironment, SecureCredentialInjector
{
  readonly files = new Map<string, string>();
  readonly secrets = new Map<string, string>();
  readonly outboundCredentials = new Map<
    string,
    { host: string; header: string; prefix?: string; value: string }
  >();
  readonly outboundInjections = new Map<string, string>();
  outboundCredentialTargets: OutboundCredentialTarget[] = [];
  recordedTargetHosts: string[] = [];
  egressRecords: EgressRecord[] = [];
  droppedTargetApi = 0;
  droppedExternal = 0;
  failReadEgressRecords = false;
  readonly writes: WriteRecording[] = [];
  readonly execs: ExecRecording[] = [];
  readonly reads: string[] = [];
  destroyed = false;
  createCount = 0;
  allowInternet: boolean | undefined;
  allowedHosts: string[] | undefined;
  resourceLimits: SandboxResourceRequest | undefined;
  resourceCeiling: SandboxResourceRequest = {
    cpuCores: 4,
    memoryMb: 12288,
    diskMb: 20480,
  };
  artifacts: Artifact[] = [];
  collectError: Error | undefined;
  failWrite = false;
  failDestroy = false;
  execOutcome: (
    command: string,
    options: ExecOptions | undefined,
  ) => ExecResult = () => ({ ...defaultExecResult });

  get commands(): string[] {
    return this.execs.map((exec) => exec.command);
  }

  assertResourceLimitsSupported(limits: SandboxResourceRequest): void {
    const ceiling = this.resourceCeiling;
    if (
      limits.cpuCores > ceiling.cpuCores ||
      limits.memoryMb > ceiling.memoryMb ||
      limits.diskMb > ceiling.diskMb
    ) {
      throw new SandboxResourceLimitsError(
        "execution.resourceLimits",
        "exceeds_supported_capacity",
      );
    }
  }

  async create(input: CreateEnvironmentInput): Promise<EnvironmentHandle> {
    this.createCount += 1;
    this.allowInternet = input.allowInternet;
    this.allowedHosts = input.allowedHosts;
    this.resourceLimits = input.resourceLimits;
    this.outboundCredentialTargets = input.outboundCredentials ?? [];
    this.recordedTargetHosts = input.recordedTargetHosts ?? [];
    this.egressRecords = [];
    this.droppedTargetApi = 0;
    this.droppedExternal = 0;
    return { id: "in-memory-environment" };
  }

  async writeFile(
    _environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void> {
    if (this.failWrite) {
      throw new Error("write failed");
    }
    const text =
      typeof content === "string" ? content : new TextDecoder().decode(content);
    this.files.set(path, text);
    this.writes.push({ path, content: text });
  }

  async readFile(
    _environment: EnvironmentHandle,
    path: string,
  ): Promise<Uint8Array> {
    this.reads.push(path);
    const content = this.files.get(path);
    if (content === undefined) {
      throw new Error(`Missing file: ${path}`);
    }
    return new TextEncoder().encode(content);
  }

  async exec(
    _environment: EnvironmentHandle,
    command: string,
    options?: ExecOptions,
  ): Promise<ExecResult> {
    this.execs.push({ command, options });
    return this.execOutcome(command, options);
  }

  async collectArtifacts(
    _environment: EnvironmentHandle,
    paths: ReadonlyArray<string>,
  ): Promise<Artifact[]> {
    if (this.collectError) {
      throw this.collectError;
    }
    return paths.map((path) => {
      const artifact = this.artifacts.find((entry) => entry.path === path);
      if (artifact === undefined) {
        throw new Error(`Missing file: ${path}`);
      }
      return artifact;
    });
  }

  recordEgress(record: EgressRecord): void {
    this.egressRecords.push(record);
  }

  async readEgressRecords(): Promise<EgressRecordsDrain> {
    if (this.failReadEgressRecords) {
      throw new Error("egress records unavailable");
    }
    const drain: EgressRecordsDrain = {
      records: this.egressRecords,
      droppedTargetApi: this.droppedTargetApi,
      droppedExternal: this.droppedExternal,
    };
    this.egressRecords = [];
    this.droppedTargetApi = 0;
    this.droppedExternal = 0;
    return drain;
  }

  async destroy(): Promise<void> {
    if (this.failDestroy) {
      throw new Error("destroy failed");
    }
    this.destroyed = true;
    this.secrets.clear();
    this.outboundCredentials.clear();
  }

  async injectSecret(
    _environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void> {
    const key = credentialInjectionTargetKey(target);
    this.outboundCredentials.set(key, {
      host: target.host,
      header: target.header,
      ...(target.prefix === undefined ? {} : { prefix: target.prefix }),
      value: secretValue,
    });
    this.secrets.set(key, secretValue);
    this.outboundInjections.set(key, secretValue);
  }

  async clearSecret(
    _environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
  ): Promise<void> {
    const key = credentialInjectionTargetKey(target);
    this.outboundCredentials.delete(key);
    this.secrets.delete(key);
  }
}
