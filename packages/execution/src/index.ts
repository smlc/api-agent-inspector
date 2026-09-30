export interface EnvironmentHandle {
  id: string;
}

export interface CreateEnvironmentInput {
  evaluationId: string;
  runId: string;
  attempt: number;
  allowInternet?: boolean;
}

export interface ExecOptions {
  cwd?: string;
  env?: Readonly<Record<string, string>>;
  timeoutMs?: number;
}

export interface ExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface Artifact {
  path: string;
  content: Uint8Array;
  contentType: string;
}

export interface ExecutionEnvironment {
  create(input: CreateEnvironmentInput): Promise<EnvironmentHandle>;
  writeFile(
    environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void>;
  readFile(environment: EnvironmentHandle, path: string): Promise<Uint8Array>;
  exec(
    environment: EnvironmentHandle,
    command: string,
    options?: ExecOptions,
  ): Promise<ExecResult>;
  collectArtifacts(
    environment: EnvironmentHandle,
    paths: ReadonlyArray<string>,
  ): Promise<Artifact[]>;
  destroy(environment: EnvironmentHandle): Promise<void>;
}
