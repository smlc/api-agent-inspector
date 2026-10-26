import { Effect } from "effect";
import { asSafeError, getSafeErrorCode } from "../safe_error.js";
import { runLogFields } from "./log_fields.js";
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
    Effect.andThen(
      Effect.logInfo("run.retry_dispatched", {
        ...runLogFields(pending.message),
        outboxId: pending.outboxId,
      }),
    ),
    Effect.catch((error) =>
      Effect.logError("run.retry_dispatch.failed", {
        ...runLogFields(pending.message),
        outboxId: pending.outboxId,
        errorCode: getSafeErrorCode(error),
      }),
    ),
  );

export const recoverExpiredRuns = Effect.fn("EvaluationRunExecutor.recover")(
  function* (repository: EvaluationRunRepository, dispatcher: RetryDispatcher) {
    const expiredAttempts = yield* Effect.tryPromise({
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

    yield* Effect.logInfo("run.recovery.finished", {
      expiredAttempts,
      retryDispatches: claimed.pending.length,
      quarantinedRetryDispatches: claimed.quarantinedOutboxIds.length,
    });

    for (const outboxId of claimed.quarantinedOutboxIds) {
      yield* Effect.logError("run.retry_dispatch.quarantined", { outboxId });
    }

    for (const pending of claimed.pending) {
      yield* dispatchRetry(repository, dispatcher, pending);
    }
  },
);
