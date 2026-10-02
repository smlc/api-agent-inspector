import { Effect, ManagedRuntime } from "effect";
import { describe, expect, it, vi } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type {
  ClaimedEvaluationRun,
  EvaluationRunRepository,
} from "./evaluation_run_repository.js";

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
    status: "claimed",
    configurationSnapshot: {
      apiId: "api_123456789012345",
      apiVersion: "v1",
      agentIds: ["codex"],
      areaIds: ["core"],
      taskKeys: ["core.create-resource"],
      sdk: { name: "sample-sdk", version: "1.0.0" },
      authentication: { method: "api_key" },
      sandbox: { url: "https://api.example.test" },
      webhook: null,
      scenario: null,
    },
  },
  attemptId: 44,
  fencingToken: "1",
  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
};

const repositoryFor = (
  overrides: Partial<EvaluationRunRepository> = {},
): EvaluationRunRepository => ({
  claim: vi.fn(async () => ({ kind: "claimed" as const, claim })),
  completeSkipped: vi.fn(async () => true),
  recoverExpiredAttempts: vi.fn(async () => 0),
  claimPendingRetryDispatches: vi.fn(async () => ({
    pending: [],
    quarantinedOutboxIds: [],
  })),
  markRetryDispatchPublished: vi.fn(async () => true),
  close: vi.fn(async () => undefined),
  ...overrides,
});

const consume = Effect.fn("EvaluationRunConsumer.test.consume")(function* (
  bodies: ReadonlyArray<unknown>,
) {
  const consumer = yield* EvaluationRunConsumer;
  return yield* consumer.consume(bodies);
});

const run = async (
  repository: EvaluationRunRepository,
  bodies: ReadonlyArray<unknown>,
) => {
  const runtime = ManagedRuntime.make(EvaluationRunConsumer.layer(repository));
  try {
    return await runtime.runPromise(consume(bodies));
  } finally {
    await runtime.dispose();
  }
};

describe("EvaluationRunConsumer", () => {
  it("claims and persists the terminal mock result", async () => {
    const repository = repositoryFor();

    await expect(run(repository, [message])).resolves.toEqual([
      { message, outcome: "skipped" },
    ]);
    expect(repository.claim).toHaveBeenCalledWith(message, 120);
    expect(repository.completeSkipped).toHaveBeenCalledOnce();
  });

  it.each(["already_active", "already_terminal", "stale"] as const)(
    "does not execute a %s delivery",
    async (kind) => {
      const repository = repositoryFor({
        claim: vi.fn(async () => ({ kind })),
      });

      await expect(run(repository, [message])).resolves.toEqual([
        { message, outcome: kind },
      ]);
      expect(repository.completeSkipped).not.toHaveBeenCalled();
    },
  );

  it("rejects malformed messages before claiming", async () => {
    const repository = repositoryFor();

    await expect(run(repository, [{ ...message, attempt: 0 }])).rejects.toThrow(
      "Invalid evaluation run queue message",
    );
    expect(repository.claim).not.toHaveBeenCalled();
  });
});
