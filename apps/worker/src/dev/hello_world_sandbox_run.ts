import type { AgentHarness } from "@api-agent-inspector/agents";
import type { Grader } from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationRunAttemptResult,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { CloudflareExecutionEnvironment } from "../adapters/cloudflare/cloudflare_execution_environment.js";
import type { EvaluationSandboxDurableObject } from "../adapters/cloudflare/evaluation_sandbox_durable_object.js";
import { R2ArtifactStore } from "../adapters/cloudflare/r2_artifact_store.js";
import type { EvaluationCredentialProvider } from "../credential_provider.js";
import { EvaluationRunOrchestrator } from "../evaluation_run_orchestrator.js";
import { StaticEvaluationExecutionSpecificationResolver } from "../evaluation_execution_specification.js";
import type {
  ClaimedEvaluationRun,
  ClaimedRetryDispatches,
  EvaluationRunClaimOutcome,
  EvaluationRunExecutionPhase,
  EvaluationRunRepository,
} from "../evaluation_run_repository.js";
import {
  HelloWorldGrader,
  HelloWorldHarness,
  helloWorldConfigurationSnapshot,
  helloWorldGraderId,
  helloWorldGraderPin,
  helloWorldTaskDefinition,
  helloWorldTaskKey,
} from "../testing/hello_world_fixtures.js";

export interface CloudflareHelloWorldSandboxEnvironment {
  RUN_SANDBOXES: DurableObjectNamespace<EvaluationSandboxDurableObject>;
  EVIDENCE_BUCKET: R2Bucket;
}

export interface HelloWorldSandboxReport {
  message: EvaluationRunQueueMessage;
  phases: EvaluationRunExecutionPhase[];
  persisted: boolean;
  outcome: EvaluationRunAttemptResult["outcome"];
  failureCategory: EvaluationRunAttemptResult["failureCategory"];
  reason: EvaluationRunAttemptResult["reason"];
  graderStatus: EvaluationRunAttemptResult["graderStatus"];
  cleanupFailures: readonly string[];
  evidence: EvaluationRunAttemptResult["evidence"];
  observedEvidence: EvaluationRunAttemptResult["observedEvidence"];
}

const tenantId = "00000000-0000-4000-8000-000000000001";

const claim: ClaimedEvaluationRun = {
  message: {
    evaluationId: "eval_dev_hello_world_01",
    tenantId,
    runId: "run_dev_hello_world_01",
    runInternalId: 9001,
    attempt: 1,
  },
  persistedRun: {
    runId: "run_dev_hello_world_01",
    evaluationId: "eval_dev_hello_world_01",
    runInternalId: 9001,
    runTenantId: tenantId,
    evaluationTenantId: tenantId,
    agentId: "codex",
    taskKey: helloWorldTaskKey,
    status: "claimed",
    configurationSnapshot: helloWorldConfigurationSnapshot,
  },
  attemptId: 9001,
  fencingToken: "1",
  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
};

const noopCredentialProvider: EvaluationCredentialProvider = {
  async provision() {},
  async revoke() {},
};

class InMemoryEvaluationRunRepository implements EvaluationRunRepository {
  readonly phases: EvaluationRunExecutionPhase[] = [];
  readonly results: EvaluationRunAttemptResult[] = [];

  async claim(): Promise<EvaluationRunClaimOutcome> {
    return { kind: "claimed", claim };
  }

  async transitionRunPhase(
    _claim: ClaimedEvaluationRun,
    phase: EvaluationRunExecutionPhase,
  ): Promise<boolean> {
    this.phases.push(phase);
    return true;
  }

  async completeAttempt(
    _claim: ClaimedEvaluationRun,
    result: EvaluationRunAttemptResult,
  ): Promise<boolean> {
    this.results.push(result);
    return true;
  }

  async recoverExpiredAttempts(): Promise<number> {
    return 0;
  }

  async claimPendingRetryDispatches(): Promise<ClaimedRetryDispatches> {
    return { pending: [], quarantinedOutboxIds: [] };
  }

  async markRetryDispatchPublished(): Promise<boolean> {
    return true;
  }

  async close(): Promise<void> {}
}

export async function runHelloWorldSandbox(
  env: CloudflareHelloWorldSandboxEnvironment,
): Promise<HelloWorldSandboxReport> {
  const execution = new CloudflareExecutionEnvironment(env.RUN_SANDBOXES);
  const repository = new InMemoryEvaluationRunRepository();
  const harnesses = new Map<EvaluationAgentId, AgentHarness>([
    ["codex", new HelloWorldHarness()],
  ]);
  const graders = new Map<string, Grader>([
    [helloWorldGraderId, new HelloWorldGrader()],
  ]);

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials: noopCredentialProvider,
    artifacts: new R2ArtifactStore(env.EVIDENCE_BUCKET),
    harnesses,
    graders,
    specificationResolver: new StaticEvaluationExecutionSpecificationResolver({
      taskCatalog: new Map([[helloWorldTaskKey, helloWorldTaskDefinition]]),
      graderCatalog: new Map([[helloWorldGraderId, helloWorldGraderPin]]),
      availableAgentIds: harnesses,
    }),
  });

  const executionRun = await Effect.runPromise(orchestrator.execute(claim));

  return {
    message: claim.message,
    phases: repository.phases,
    persisted: executionRun.persisted,
    outcome: executionRun.result.outcome,
    failureCategory: executionRun.result.failureCategory,
    reason: executionRun.result.reason,
    graderStatus: executionRun.result.graderStatus,
    cleanupFailures: executionRun.cleanupFailures,
    evidence: executionRun.result.evidence,
    observedEvidence: executionRun.result.observedEvidence,
  };
}
