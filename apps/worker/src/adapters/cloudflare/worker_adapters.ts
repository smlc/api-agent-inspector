import type { AgentHarness } from "@api-agent-inspector/agents";
import type { Grader } from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationTaskDefinition,
} from "@api-agent-inspector/shared";
import { PostgresEvaluationRunRepository } from "../neon/postgres_evaluation_run_repository.js";
import { CredentialProvisioningError } from "../../credential_provider.js";
import type { EvaluationCredentialProvider } from "../../credential_provider.js";
import { EvaluationRunOrchestrator } from "../../evaluation_run_orchestrator.js";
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
  const evaluationRuns = new PostgresEvaluationRunRepository(
    env.HYPERDRIVE.connectionString,
  );

  const orchestrator = new EvaluationRunOrchestrator({
    repository: evaluationRuns,
    execution,
    credentialInjector: execution,
    credentials: notConfiguredCredentialProvider,
    artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
    harnesses: new Map<EvaluationAgentId, AgentHarness>(),
    graders: new Map<string, Grader>(),
    taskDefinitions: new Map<string, EvaluationTaskDefinition>(),
  });

  return {
    evaluationRuns,
    retryDispatcher: new DispatchWorkerClient(
      env.DISPATCH_WORKER,
      env.DISPATCH_SERVICE_TOKEN,
    ),
    execution,
    credentialInjector: execution,
    artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
    orchestrator,
  };
};
