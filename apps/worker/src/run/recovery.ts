import { Effect } from "effect";
import { asSafeError, getSafeErrorCode } from "../safe_error.js";
import type {
  EvaluationRunRepository,
  PendingRetryDispatch,
} from "./repository.js";
import type { RetryDispatcher } from "./retry_dispatcher.js";

const recoveryBatchSize = 50;
const retryDispatchBatchSize = 50;
const retryDispatchLeaseDurationSeconds = 60;
const maximumAttempts = 3;

const dispatchRetry = (
  repository: EvaluationRunRepository,
  dispatcher: RetryDispatcher,
  pending: PendingRetryDispatch,
) =>
  Effect.tryPromise({
    try: async () => {
      await dispatcher.dispatch(pending.message);
      await repository.markRetryDispatchPublished(
        pending.outboxId,
        pending.claimToken,
      );
    },
    catch: (cause) => asSafeError("Failed to publish retry dispatch", cause),
  }).pipe(
    Effect.catch((error) =>
      Effect.logError("Retry dispatch publication failed", {
        outboxId: pending.outboxId,
        evaluationId: pending.message.evaluationId,
        runId: pending.message.runId,
        attempt: pending.message.attempt,
        errorCode: getSafeErrorCode(error),
      }),
    ),
  );

export const recoverExpiredRuns = Effect.fn("EvaluationRunExecutor.recover")(
  function* (
    repository: EvaluationRunRepository,
    dispatcher: RetryDispatcher,
  ) {
    yield* Effect.tryPromise({
      try: () =>
        repository.recoverExpiredAttempts(recoveryBatchSize, maximumAttempts),
      catch: (cause) =>
        asSafeError("Failed to recover expired attempts", cause),
    });

    const claimed = yield* Effect.tryPromise({
      try: () =>
        repository.claimPendingRetryDispatches(
          retryDispatchBatchSize,
          retryDispatchLeaseDurationSeconds,
        ),
      catch: (cause) =>
        asSafeError("Failed to claim pending retry dispatches", cause),
    });

    for (const outboxId of claimed.quarantinedOutboxIds) {
      yield* Effect.logError(
        "Skipped retry dispatch with unparseable payload",
        { outboxId },
      );
    }

    for (const pending of claimed.pending) {
      yield* dispatchRetry(repository, dispatcher, pending);
    }
  },
);
