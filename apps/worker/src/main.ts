import { Effect, ManagedRuntime } from "effect";
import { createCloudflareWorkerAdapters } from "./adapters/cloudflare/worker_adapters.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./adapters/cloudflare/cloudflare_environment.js";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type {
  EvaluationRunRepository,
  PendingRetryDispatch,
} from "./evaluation_run_repository.js";
import type { RetryDispatcher } from "./retry_dispatcher.js";
import { asSafeError, getSafeErrorCode } from "./safe_error.js";

type EvaluationRunQueueDelivery = Pick<Message<unknown>, "body">;

type EvaluationRunBatch = {
  messages: readonly EvaluationRunQueueDelivery[];
};

const recoveryBatchSize = 50;
const retryDispatchBatchSize = 50;
const retryDispatchLeaseDurationSeconds = 60;
const maximumAttempts = 3;

export const handleBatch = Effect.fn("EvaluationWorker.handleBatch")(function* (
  batch: EvaluationRunBatch,
) {
  const consumer = yield* EvaluationRunConsumer;
  return yield* consumer.consume(batch.messages.map(({ body }) => body));
});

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

export const recoverExpiredRuns = Effect.fn(
  "EvaluationWorker.recoverExpiredRuns",
)(function* (
  repository: EvaluationRunRepository,
  dispatcher: RetryDispatcher,
) {
  yield* Effect.tryPromise({
    try: () =>
      repository.recoverExpiredAttempts(recoveryBatchSize, maximumAttempts),
    catch: (cause) => asSafeError("Failed to recover expired attempts", cause),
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
});

const runQueueBatch = async (
  batch: MessageBatch<unknown>,
  env: CloudflareEvaluationWorkerEnvironment,
) => {
  const adapters = createCloudflareWorkerAdapters(env);
  const { evaluationRuns: repository, orchestrator } = adapters;
  const runtime = ManagedRuntime.make(
    EvaluationRunConsumer.layer({ repository, orchestrator }),
  );

  try {
    await runtime.runPromise(handleBatch(batch));
  } finally {
    try {
      await runtime.dispose();
    } finally {
      await repository.close();
    }
  }
};

const runRecovery = async (env: CloudflareEvaluationWorkerEnvironment) => {
  const adapters = createCloudflareWorkerAdapters(env);

  try {
    await Effect.runPromise(
      recoverExpiredRuns(adapters.evaluationRuns, adapters.retryDispatcher),
    );
  } finally {
    await adapters.evaluationRuns.close();
  }
};

export default {
  queue: runQueueBatch,
  scheduled: async (
    _controller: ScheduledController,
    env: CloudflareEvaluationWorkerEnvironment,
  ) => runRecovery(env),
};
