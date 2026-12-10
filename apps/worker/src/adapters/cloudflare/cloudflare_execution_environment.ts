import type {
  Artifact,
  CreateEnvironmentInput,
  EgressRecordsDrain,
  EnvironmentHandle,
  ExecOptions,
  ExecResult,
  ExecutionEnvironment,
  SandboxResourceRequest,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import type { CredentialInjectionTarget } from "@api-agent-inspector/shared";
import type { EvaluationSandboxDurableObject } from "./evaluation_sandbox_durable_object.js";
import { resolveSandboxInstanceType } from "./sandbox_instance.js";

export class CloudflareExecutionEnvironment
  implements ExecutionEnvironment, SecureCredentialInjector
{
  constructor(
    private readonly namespace: DurableObjectNamespace<EvaluationSandboxDurableObject>,
  ) {}

  assertResourceLimitsSupported(limits: SandboxResourceRequest): void {
    resolveSandboxInstanceType(limits);
  }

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

  async readEgressRecords(
    environment: EnvironmentHandle,
  ): Promise<EgressRecordsDrain> {
    return this.stub(environment).drainEgressRecords();
  }

  async destroy(environment: EnvironmentHandle): Promise<void> {
    await this.stub(environment).destroy();
  }

  async injectSecret(
    environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void> {
    await this.stub(environment).injectSecret(target, secretValue);
  }

  async clearSecret(
    environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
  ): Promise<void> {
    await this.stub(environment).clearSecret(target);
  }

  private stub(environment: EnvironmentHandle) {
    return this.namespace.get(this.namespace.idFromString(environment.id));
  }
}
