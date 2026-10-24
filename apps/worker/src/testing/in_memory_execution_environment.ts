import type {
  Artifact,
  CreateEnvironmentInput,
  EnvironmentHandle,
  ExecOptions,
  ExecResult,
  ExecutionEnvironment,
  SandboxInstanceType,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import type { CredentialInjectionTarget } from "@api-agent-inspector/shared";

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

function targetKey(target: CredentialInjectionTarget): string {
  return target.kind === "environment"
    ? `environment:${target.name}`
    : `file:${target.path}`;
}

export class InMemoryExecutionEnvironment
  implements ExecutionEnvironment, SecureCredentialInjector
{
  readonly files = new Map<string, string>();
  readonly secrets = new Map<string, string>();
  readonly writes: WriteRecording[] = [];
  readonly execs: ExecRecording[] = [];
  readonly reads: string[] = [];
  destroyed = false;
  allowInternet: boolean | undefined;
  allowedHosts: string[] | undefined;
  instance: SandboxInstanceType | undefined;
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

  async create(input: CreateEnvironmentInput): Promise<EnvironmentHandle> {
    this.allowInternet = input.allowInternet;
    this.allowedHosts = input.allowedHosts;
    this.instance = input.instance;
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

  async collectArtifacts(): Promise<Artifact[]> {
    if (this.collectError) {
      throw this.collectError;
    }
    return this.artifacts;
  }

  async destroy(): Promise<void> {
    if (this.failDestroy) {
      throw new Error("destroy failed");
    }
    this.destroyed = true;
    this.secrets.clear();
  }

  async injectSecret(
    _environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void> {
    this.secrets.set(targetKey(target), secretValue);
  }

  async clearSecret(
    _environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
  ): Promise<void> {
    this.secrets.delete(targetKey(target));
  }
}
