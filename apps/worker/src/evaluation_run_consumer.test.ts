import type { EvaluationRunAttemptResult } from "@api-agent-inspector/shared";
import { Effect, ManagedRuntime } from "effect";
import { describe, expect, it, vi } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type {
  EvaluationRunExecution,
  EvaluationRunOrchestrator,
} from "./evaluation_run_orchestrator.js";
import type {
  ClaimedEvaluationRun,
  EvaluationRunRepository,
} from "./evaluation_run_repository.js";
import { validConfigurationSnapshot } from "./testing/valid_configuration_snapshot.js";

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

const repositoryFor = (
  overrides: Partial<EvaluationRunRepository> = {},
): EvaluationRunRepository => ({
  claim: vi.fn(async () => ({ kind: "claimed" as const, claim })),
  transitionRunPhase: vi.fn(async () => true),
  completeAttempt: vi.fn(async () => true),
  recoverExpiredAttempts: vi.fn(async () => 0),
  claimPendingRetryDispatches: vi.fn(async () => ({
    pending: [],
    quarantinedOutboxIds: [],
  })),
  markRetryDispatchPublished: vi.fn(async () => true),
  close: vi.fn(async () => undefined),
  ...overrides,
});

const orchestratorFor = (
  execution: EvaluationRunExecution = {
    persisted: true,
    result: completedResult,
    cleanupFailures: [],
  },
): EvaluationRunOrchestrator =>
  ({ execute: vi.fn(() => Effect.succeed(execution)) }) as unknown as EvaluationRunOrchestrator;

const consume = Effect.fn("EvaluationRunConsumer.test.consume")(function* (
  bodies: ReadonlyArray<unknown>,
) {
  const consumer = yield* EvaluationRunConsumer;
  return yield* consumer.consume(bodies);
});

const run = async (
  repository: EvaluationRunRepository,
  orchestrator: EvaluationRunOrchestrator,
  bodies: ReadonlyArray<unknown>,
) => {
  const runtime = ManagedRuntime.make(
    EvaluationRunConsumer.layer({ repository, orchestrator }),
  );
  try {
    return await runtime.runPromise(consume(bodies));
  } finally {
    await runtime.dispose();
  }
};

describe("EvaluationRunConsumer", () => {
  it("claims and reports the terminal execution outcome", async () => {
    const repository = repositoryFor();
    const orchestrator = orchestratorFor();

    await expect(run(repository, orchestrator, [message])).resolves.toEqual([
      { message, outcome: "completed" },
    ]);
    expect(repository.claim).toHaveBeenCalledWith(message, 120);
    expect(orchestrator.execute).toHaveBeenCalledWith(claim);
  });

  it("reports a fenced execution without replacing the outcome", async () => {
    const orchestrator = orchestratorFor({
      persisted: false,
      result: completedResult,
      cleanupFailures: [],
    });

    await expect(run(repositoryFor(), orchestrator, [message])).resolves.toEqual(
      [{ message, outcome: "fenced" }],
    );
  });

  it.each(["already_active", "already_terminal", "stale"] as const)(
    "does not execute a %s delivery",
    async (kind) => {
      const repository = repositoryFor({
        claim: vi.fn(async () => ({ kind })),
      });
      const orchestrator = orchestratorFor();

      await expect(run(repository, orchestrator, [message])).resolves.toEqual([
        { message, outcome: kind },
      ]);
      expect(orchestrator.execute).not.toHaveBeenCalled();
    },
  );

  it("rejects malformed messages before claiming", async () => {
    const repository = repositoryFor();

    await expect(
      run(repository, orchestratorFor(), [{ ...message, attempt: 0 }]),
    ).rejects.toThrow("Invalid evaluation run queue message");
    expect(repository.claim).not.toHaveBeenCalled();
  });
});
