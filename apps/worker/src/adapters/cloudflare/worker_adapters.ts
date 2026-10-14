import type { AgentHarness } from "@api-agent-inspector/agents";
import type { Grader } from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { PostgresEvaluationRunRepository } from "../neon/postgres_evaluation_run_repository.js";
import { CredentialProvisioningError } from "../../credential_provider.js";
import type { EvaluationCredentialProvider } from "../../credential_provider.js";
import { EvaluationRunExecutor } from "../../run/index.js";
import { EvaluationRunOrchestrator } from "../../run/orchestrator.js";
import { StaticEvaluationExecutionSpecificationResolver } from "../../run/specification.js";
import { DispatchWorkerClient } from "./dispatch_worker_client.js";
import { CloudflareExecutionEnvironment } from "./cloudflare_execution_environment.js";
import { R2ArtifactStore } from "./r2_artifact_store.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

const notConfiguredCredentialProvider: EvaluationCredentialProvider = {
  async provision() {
    throw new CredentialProvisioningError("credential_provider_failed");
  },
  async revoke() {},
};

export const createCloudflareWorkerAdapters = (
  env: CloudflareEvaluationWorkerEnvironment,
) => {
  const execution = new CloudflareExecutionEnvironment(env.RUN_SANDBOXES);
  const repository = new PostgresEvaluationRunRepository(
    env.HYPERDRIVE.connectionString,
  );
  const harnesses = new Map<EvaluationAgentId, AgentHarness>();
  const graders = new Map<string, Grader>();

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials: notConfiguredCredentialProvider,
    artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
    harnesses,
    graders,
    specificationResolver: new StaticEvaluationExecutionSpecificationResolver({
      taskCatalog: new Map<string, EvaluationTaskDefinition>(),
      graderCatalog: new Map<string, ImmutableVersionPin>(),
      availableAgentIds: harnesses,
    }),
  });

  const executor = new EvaluationRunExecutor({
    repository,
    retryDispatcher: new DispatchWorkerClient(
      env.DISPATCH_WORKER,
      env.DISPATCH_SERVICE_TOKEN,
    ),
    orchestrator,
  });

  return { executor };
};
