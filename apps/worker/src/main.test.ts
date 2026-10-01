import { Effect, Layer, ManagedRuntime } from "effect";
import { describe, expect, it, vi } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type { EvaluationRunRepository } from "./evaluation_run_repository.js";
import { recoverExpiredRuns } from "./main.js";
import worker, { handleBatch } from "./main.js";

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
    const repository: EvaluationRunRepository = {
      claim: async () => ({ kind: "already_terminal" }),
      completeSkipped: async () => false,
      recoverExpiredAttempts: async () => 1,
      claimPendingRetryDispatches: async () => [
        {
          outboxId: 9,
          claimToken: "claim-token",
          message: {
            evaluationId: "eval_123456789012345",
            tenantId: "00000000-0000-4000-8000-000000000001",
            runId: "run_123456789012345",
            runInternalId: 101,
            attempt: 2,
          },
        },
      ],
      markRetryDispatchPublished: async () => true,
      close: async () => undefined,
    };
    const dispatched: unknown[] = [];
    const markPublished = vi.fn(async () => true);
    repository.markRetryDispatchPublished = markPublished;

    await recoverExpiredRuns(repository, {
      dispatch: async (message) => {
        dispatched.push(message);
      },
    });

    expect(dispatched).toHaveLength(1);
    expect(markPublished).toHaveBeenCalledWith(9, "claim-token");
  });

  it("leaves a retry intent leased when dispatch fails", async () => {
    const markPublished = vi.fn(async () => true);
    const repository: EvaluationRunRepository = {
      claim: async () => ({ kind: "already_terminal" }),
      completeSkipped: async () => false,
      recoverExpiredAttempts: async () => 1,
      claimPendingRetryDispatches: async () => [
        {
          outboxId: 9,
          claimToken: "claim-token",
          message: {
            evaluationId: "eval_123456789012345",
            tenantId: "00000000-0000-4000-8000-000000000001",
            runId: "run_123456789012345",
            runInternalId: 101,
            attempt: 2,
          },
        },
      ],
      markRetryDispatchPublished: markPublished,
      close: async () => undefined,
    };

    await recoverExpiredRuns(repository, {
      dispatch: async () => {
        throw new Error("dispatch unavailable");
      },
    });

    expect(markPublished).not.toHaveBeenCalled();
  });
});
