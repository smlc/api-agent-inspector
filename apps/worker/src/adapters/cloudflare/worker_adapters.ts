import { PostgresEvaluationRunRepository } from "../neon/postgres_evaluation_run_repository.js";
import { CloudflareExecutionEnvironment } from "./cloudflare_execution_environment.js";
import { R2ArtifactStore } from "./r2_artifact_store.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

export const createCloudflareWorkerAdapters = (
  env: CloudflareEvaluationWorkerEnvironment,
) => ({
  evaluationRuns: new PostgresEvaluationRunRepository(
    env.HYPERDRIVE.connectionString,
  ),
  execution: new CloudflareExecutionEnvironment(env.RUN_SANDBOXES),
  artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
});
