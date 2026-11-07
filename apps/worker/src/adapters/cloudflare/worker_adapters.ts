import { PostgresEvaluationRunRepository } from "../neon/postgres_evaluation_run_repository.js";
import { defaultEncryptionKeyId } from "@api-agent-inspector/credential-crypto";
import { PostgresAgentProfileCredentialReader } from "../neon/postgres_agent_profile_credential_reader.js";
import { PostgresApiConnectionReader } from "../neon/postgres_api_connection_reader.js";
import { createBuiltinWorkerCatalog } from "../../catalog/index.js";
import { EvaluationRunExecutor } from "../../run/index.js";
import { EvaluationRunOrchestrator } from "../../run/orchestrator.js";
import { StaticEvaluationExecutionSpecificationResolver } from "../../run/specification.js";
import { ApiConnectionResolver } from "../../api_connection/api_connection_resolver.js";
import { DispatchWorkerClient } from "./dispatch_worker_client.js";
import { CloudflareExecutionEnvironment } from "./cloudflare_execution_environment.js";
import { R2ArtifactStore } from "./r2_artifact_store.js";
import { AgentProfileCredentialProvider } from "./agent_profile_credential_provider.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

export const createCloudflareWorkerAdapters = (
  env: CloudflareEvaluationWorkerEnvironment,
) => {
  const execution = new CloudflareExecutionEnvironment(env.RUN_SANDBOXES);
  const repository = new PostgresEvaluationRunRepository(
    env.HYPERDRIVE.connectionString,
  );
  const { taskCatalog, graderCatalog, harnesses, graders, credentials } =
    createBuiltinWorkerCatalog();
  const encryption = {
    key: env.AGENT_CREDENTIAL_ENCRYPTION_KEY,
    keyId: env.AGENT_CREDENTIAL_ENCRYPTION_KEY_ID ?? defaultEncryptionKeyId,
  };
  const profileCredentials = new AgentProfileCredentialProvider(
    credentials,
    new PostgresAgentProfileCredentialReader(env.HYPERDRIVE.connectionString),
    encryption,
  );
  const apiConnections = new ApiConnectionResolver(
    new PostgresApiConnectionReader(env.HYPERDRIVE.connectionString),
    encryption,
  );

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials: profileCredentials,
    apiConnections,
    artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
    harnesses,
    graders,
    specificationResolver: new StaticEvaluationExecutionSpecificationResolver({
      taskCatalog,
      graderCatalog,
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
