import { Effect, Layer, ManagedRuntime } from "effect";
import { describe, expect, it, vi } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type {
  EvaluationRunRepository,
  PendingRetryDispatch,
} from "./evaluation_run_repository.js";
import { recoverExpiredRuns } from "./main.js";
import worker, { handleBatch } from "./main.js";

const retryMessage: PendingRetryDispatch["message"] = {
  evaluationId: "eval_123456789012345",
  tenantId: "00000000-0000-4000-8000-000000000001",
  runId: "run_123456789012345",
  runInternalId: 101,
  attempt: 2,
};

const pendingDispatch = (
  overrides: Partial<PendingRetryDispatch> = {},
): PendingRetryDispatch => ({
  outboxId: 9,
  claimToken: "claim-token",
  message: retryMessage,
  ...overrides,
});

const repositoryWithPending = (
  pending: PendingRetryDispatch[],
  quarantinedOutboxIds: number[] = [],
): EvaluationRunRepository => ({
  claim: async () => ({ kind: "already_terminal" }),
  transitionRunPhase: async () => false,
  completeAttempt: async () => false,
  recoverExpiredAttempts: async () => 1,
  claimPendingRetryDispatches: async () => ({ pending, quarantinedOutboxIds }),
  markRetryDispatchPublished: async () => true,
  close: async () => undefined,
});

const runRecovery = (
  repository: EvaluationRunRepository,
  dispatch: (message: PendingRetryDispatch["message"]) => Promise<void>,
) =>
  Effect.runPromise(
    recoverExpiredRuns(repository, { dispatch }),
  );

describe("evaluation worker queue handler", () => {
  it("forwards every delivery body to the consumer", async () => {
    const bodies: unknown[] = [{ payload: "first" }, null];
    const received: unknown[][] = [];
    const runtime = ManagedRuntime.make(
      Layer.succeed(
        EvaluationRunConsumer,
        EvaluationRunConsumer.of({
          consume: (messages) =>
            Effect.sync(() => {
              received.push([...messages]);
              return [];
            }),
        }),
      ),
    );

    try {
      await runtime.runPromise(
        handleBatch({ messages: bodies.map((body) => ({ body })) }),
      );
    } finally {
      await runtime.dispose();
    }

    expect(received).toEqual([bodies]);
  });

  it("is exported as the Cloudflare queue handler", () => {
    expect(worker.queue).toBeTypeOf("function");
    expect(worker.scheduled).toBeTypeOf("function");
  });

  it("dispatches recovered attempts and marks the intent published", async () => {
    const repository = repositoryWithPending([pendingDispatch()]);
    const dispatched: unknown[] = [];
    const markPublished = vi.fn(async () => true);
    repository.markRetryDispatchPublished = markPublished;

    await runRecovery(repository, async (message) => {
      dispatched.push(message);
    });

    expect(dispatched).toHaveLength(1);
    expect(markPublished).toHaveBeenCalledWith(9, "claim-token");
  });

  it("leaves a retry intent leased when dispatch fails", async () => {
    const markPublished = vi.fn(async () => true);
    const repository = repositoryWithPending([pendingDispatch()]);
    repository.markRetryDispatchPublished = markPublished;

    await runRecovery(repository, async () => {
      throw new Error("dispatch unavailable");
    });

    expect(markPublished).not.toHaveBeenCalled();
  });

  it("keeps publishing after one dispatch fails", async () => {
    const markPublished = vi.fn(async () => true);
    const repository = repositoryWithPending([
      pendingDispatch({ outboxId: 9, claimToken: "first-token" }),
      pendingDispatch({ outboxId: 10, claimToken: "second-token" }),
      pendingDispatch({ outboxId: 11, claimToken: "third-token" }),
    ]);
    repository.markRetryDispatchPublished = markPublished;
    const dispatched: number[] = [];

    await runRecovery(repository, async (message) => {
      dispatched.push(message.attempt);

      if (dispatched.length === 1) {
        throw new Error("dispatch unavailable");
      }
    });

    expect(dispatched).toHaveLength(3);
    expect(markPublished).toHaveBeenCalledTimes(2);
    expect(markPublished).toHaveBeenCalledWith(10, "second-token");
    expect(markPublished).toHaveBeenCalledWith(11, "third-token");
  });

  it("continues past quarantined payloads", async () => {
    const markPublished = vi.fn(async () => true);
    const repository = repositoryWithPending(
      [pendingDispatch({ outboxId: 10, claimToken: "second-token" })],
      [7],
    );
    repository.markRetryDispatchPublished = markPublished;
    const dispatched: unknown[] = [];

    await runRecovery(repository, async (message) => {
      dispatched.push(message);
    });

    expect(dispatched).toHaveLength(1);
    expect(markPublished).toHaveBeenCalledWith(10, "second-token");
  });
});