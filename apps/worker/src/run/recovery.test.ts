import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { captureRunSteps } from "../testing/effect_log_capture.js";
import { InMemoryEvaluationRunRepository } from "../testing/in_memory_evaluation_run_repository.js";
import { recoverExpiredRuns } from "./recovery.js";
import type { PendingRetryDispatch } from "./repository.js";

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
): InMemoryEvaluationRunRepository =>
  new InMemoryEvaluationRunRepository({
    claimOutcome: { kind: "already_terminal" },
    recoveredAttempts: 1,
    pendingRetryDispatches: { pending, quarantinedOutboxIds },
  });

const runRecovery = (
  repository: InMemoryEvaluationRunRepository,
  dispatch: (message: PendingRetryDispatch["message"]) => Promise<void>,
) => Effect.runPromise(recoverExpiredRuns(repository, { dispatch }));

describe("recoverExpiredRuns", () => {
  it("dispatches recovered attempts and marks the intent published", async () => {
    const repository = repositoryWithPending([pendingDispatch()]);
    const dispatched: unknown[] = [];

    await runRecovery(repository, async (message) => {
      dispatched.push(message);
    });

    expect(dispatched).toHaveLength(1);
    expect(repository.publishedRetryDispatches).toEqual([
      { outboxId: 9, claimToken: "claim-token" },
    ]);
  });

  it("logs each recovery step under the evaluation id", async () => {
    const repository = repositoryWithPending([pendingDispatch()]);
    const logs = captureRunSteps();

    try {
      await runRecovery(repository, async () => {});
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      {
        message: "run.recovery.finished",
        expiredAttempts: 1,
        retryDispatches: 1,
        quarantinedRetryDispatches: 0,
      },
      {
        message: "run.retry_dispatched",
        evaluationId: retryMessage.evaluationId,
        runId: retryMessage.runId,
        attempt: 2,
        outboxId: 9,
      },
    ]);
  });

  it("logs a failed retry dispatch under the evaluation id", async () => {
    const repository = repositoryWithPending([pendingDispatch()]);
    const logs = captureRunSteps();

    try {
      await runRecovery(repository, async () => {
        throw new Error("dispatch unavailable");
      });
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      expect.objectContaining({ message: "run.recovery.finished" }),
      expect.objectContaining({
        message: "run.retry_dispatch.failed",
        evaluationId: retryMessage.evaluationId,
        runId: retryMessage.runId,
        attempt: 2,
        outboxId: 9,
      }),
    ]);
  });

  it("leaves a retry intent leased when dispatch fails", async () => {
    const repository = repositoryWithPending([pendingDispatch()]);

    await runRecovery(repository, async () => {
      throw new Error("dispatch unavailable");
    });

    expect(repository.publishedRetryDispatches).toEqual([]);
  });

  it("keeps publishing after one dispatch fails", async () => {
    const repository = repositoryWithPending([
      pendingDispatch({ outboxId: 9, claimToken: "first-token" }),
      pendingDispatch({ outboxId: 10, claimToken: "second-token" }),
      pendingDispatch({ outboxId: 11, claimToken: "third-token" }),
    ]);
    const dispatched: number[] = [];

    await runRecovery(repository, async (message) => {
      dispatched.push(message.attempt);

      if (dispatched.length === 1) {
        throw new Error("dispatch unavailable");
      }
    });

    expect(dispatched).toHaveLength(3);
    expect(repository.publishedRetryDispatches).toEqual([
      { outboxId: 10, claimToken: "second-token" },
      { outboxId: 11, claimToken: "third-token" },
    ]);
  });

  it("continues past quarantined payloads", async () => {
    const repository = repositoryWithPending(
      [pendingDispatch({ outboxId: 10, claimToken: "second-token" })],
      [7],
    );
    const dispatched: unknown[] = [];

    await runRecovery(repository, async (message) => {
      dispatched.push(message);
    });

    expect(dispatched).toHaveLength(1);
    expect(repository.publishedRetryDispatches).toEqual([
      { outboxId: 10, claimToken: "second-token" },
    ]);
  });
});
