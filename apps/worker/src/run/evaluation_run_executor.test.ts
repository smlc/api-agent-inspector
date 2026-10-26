import type { EvaluationRunAttemptResult } from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { captureRunSteps } from "../testing/effect_log_capture.js";
import { InMemoryEvaluationRunRepository } from "../testing/in_memory_evaluation_run_repository.js";
import { validConfigurationSnapshot } from "../testing/valid_configuration_snapshot.js";
import type { RunOrchestrator } from "./index.js";
import { EvaluationRunExecutor } from "./index.js";
import type { EvaluationRunExecution } from "./orchestrator.js";
import type {
  ClaimedEvaluationRun,
  EvaluationRunRepository,
} from "./repository.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const message = {
  evaluationId: "eval_123456789012345",
  tenantId,
  runId: "run_123456789012345",
  runInternalId: 101,
  attempt: 1,
};

const claim: ClaimedEvaluationRun = {
  message,
  persistedRun: {
    runId: message.runId,
    evaluationId: message.evaluationId,
    runInternalId: message.runInternalId,
    runTenantId: tenantId,
    evaluationTenantId: tenantId,
    agentId: "codex",
    taskKey: "core.create-resource",
    status: "claimed",
    configurationSnapshot: validConfigurationSnapshot,
  },
  attemptId: 44,
  fencingToken: "1",
  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
};

const completedResult: EvaluationRunAttemptResult = {
  outcome: "completed",
  reason: null,
  failureCategory: null,
  graderId: "builtin.api-readiness",
  graderStatus: "pass",
  graderExplanation: "Resource creation observed",
  durationMs: 10,
  evidence: [],
  observedEvidence: {
    repository: { snapshotDigest: "sha256:abc" },
    runtime: { name: "go", version: "1.24" },
    dependencies: [],
    commands: [],
    sdkUsage: [],
    apiInteractions: [],
    artifacts: [],
  },
};

const claimedRepository = (): InMemoryEvaluationRunRepository =>
  new InMemoryEvaluationRunRepository({
    claimOutcome: { kind: "claimed", claim },
  });

const orchestratorReturning = (
  execution: EvaluationRunExecution,
): RunOrchestrator => ({ execute: vi.fn(() => Effect.succeed(execution)) });

const executorFor = (
  repository: EvaluationRunRepository,
  orchestrator: RunOrchestrator,
): EvaluationRunExecutor =>
  new EvaluationRunExecutor({
    repository,
    retryDispatcher: { dispatch: async () => {} },
    orchestrator,
  });

describe("EvaluationRunExecutor", () => {
  it("claims and reports the terminal execution outcome", async () => {
    const repository = claimedRepository();
    const orchestrator = orchestratorReturning({
      persisted: true,
      result: completedResult,
      cleanupFailures: [],
    });

    await expect(
      executorFor(repository, orchestrator).consume([message]),
    ).resolves.toEqual([{ message, outcome: "completed" }]);
    expect(repository.claimCalls).toEqual([
      { message, leaseDurationSeconds: 120 },
    ]);
    expect(orchestrator.execute).toHaveBeenCalledWith(claim);
  });

  it("reports a fenced execution without replacing the outcome", async () => {
    const orchestrator = orchestratorReturning({
      persisted: false,
      result: completedResult,
      cleanupFailures: [],
    });

    await expect(
      executorFor(claimedRepository(), orchestrator).consume([message]),
    ).resolves.toEqual([{ message, outcome: "fenced" }]);
  });

  it.each(["already_active", "already_terminal", "stale"] as const)(
    "does not execute a %s delivery",
    async (kind) => {
      const repository = new InMemoryEvaluationRunRepository({
        claimOutcome: { kind },
      });
      const orchestrator = orchestratorReturning({
        persisted: true,
        result: completedResult,
        cleanupFailures: [],
      });

      await expect(
        executorFor(repository, orchestrator).consume([message]),
      ).resolves.toEqual([{ message, outcome: kind }]);
      expect(orchestrator.execute).not.toHaveBeenCalled();
    },
  );

  it("logs the run trail under the evaluation id", async () => {
    const logs = captureRunSteps();

    try {
      await executorFor(
        claimedRepository(),
        orchestratorReturning({
          persisted: true,
          result: completedResult,
          cleanupFailures: [],
        }),
      ).consume([message]);
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      {
        message: "run.received",
        evaluationId: message.evaluationId,
        runId: message.runId,
        attempt: 1,
      },
      {
        message: "run.claimed",
        evaluationId: message.evaluationId,
        runId: message.runId,
        attempt: 1,
      },
      expect.objectContaining({
        message: "run.finished",
        evaluationId: message.evaluationId,
        runId: message.runId,
        attempt: 1,
        outcome: "completed",
        persisted: true,
      }),
    ]);
  });

  it("logs a skipped delivery with its reason", async () => {
    const logs = captureRunSteps();

    try {
      await executorFor(
        new InMemoryEvaluationRunRepository({
          claimOutcome: { kind: "already_active" },
        }),
        orchestratorReturning({
          persisted: true,
          result: completedResult,
          cleanupFailures: [],
        }),
      ).consume([message]);
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      expect.objectContaining({
        message: "run.received",
        evaluationId: message.evaluationId,
      }),
      expect.objectContaining({
        message: "run.skipped",
        evaluationId: message.evaluationId,
        runId: message.runId,
        reason: "already_active",
      }),
    ]);
  });

  it("rejects malformed messages before claiming", async () => {
    const repository = claimedRepository();

    await expect(
      executorFor(
        repository,
        orchestratorReturning({
          persisted: true,
          result: completedResult,
          cleanupFailures: [],
        }),
      ).consume([{ ...message, attempt: 0 }]),
    ).rejects.toThrow("Invalid evaluation run queue message");
    expect(repository.claimCalls).toEqual([]);
  });
});
