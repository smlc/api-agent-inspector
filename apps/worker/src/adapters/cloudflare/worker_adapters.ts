import { PostgresEvaluationRunRepository } from "../neon/postgres_evaluation_run_repository.js";
import { DispatchWorkerClient } from "./dispatch_worker_client.js";
import { CloudflareExecutionEnvironment } from "./cloudflare_execution_environment.js";
import { R2ArtifactStore } from "./r2_artifact_store.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

export const createCloudflareWorkerAdapters = (
  env: CloudflareEvaluationWorkerEnvironment,
) => {
  const execution = new CloudflareExecutionEnvironment(env.RUN_SANDBOXES);

  return {
    evaluationRuns: new PostgresEvaluationRunRepository(
      env.HYPERDRIVE.connectionString,
    ),
    retryDispatcher: new DispatchWorkerClient(
      env.DISPATCH_WORKER,
      env.DISPATCH_SERVICE_TOKEN,
    ),
    execution,
    credentialInjector: execution,
    artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
  };
};
