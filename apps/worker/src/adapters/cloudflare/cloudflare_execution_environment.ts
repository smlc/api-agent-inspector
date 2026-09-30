import type {
  Artifact,
  CreateEnvironmentInput,
  EnvironmentHandle,
  ExecOptions,
  ExecResult,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import type { EvaluationSandboxDurableObject } from "./evaluation_sandbox_durable_object.js";

export class CloudflareExecutionEnvironment implements ExecutionEnvironment {
  constructor(
    private readonly namespace: DurableObjectNamespace<EvaluationSandboxDurableObject>,
  ) {}

  async create(input: CreateEnvironmentInput): Promise<EnvironmentHandle> {
    const id = this.namespace.newUniqueId();
    await this.namespace.get(id).create(input);
    return { id: id.toString() };
  }

  async writeFile(
    environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void> {
    await this.stub(environment).writeFile(path, content);
  }

  async readFile(
    environment: EnvironmentHandle,
    path: string,
  ): Promise<Uint8Array> {
    return this.stub(environment).readFile(path);
  }

  async exec(
    environment: EnvironmentHandle,
    command: string,
    options?: ExecOptions,
  ): Promise<ExecResult> {
    return this.stub(environment).exec(command, options);
  }

  async collectArtifacts(
    environment: EnvironmentHandle,
    paths: ReadonlyArray<string>,
  ): Promise<Artifact[]> {
    return this.stub(environment).collectArtifacts(paths);
  }

  async destroy(environment: EnvironmentHandle): Promise<void> {
    await this.stub(environment).destroy();
  }

  private stub(environment: EnvironmentHandle) {
    return this.namespace.get(this.namespace.idFromString(environment.id));
  }
}
