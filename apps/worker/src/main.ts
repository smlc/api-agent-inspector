import { Effect, ManagedRuntime } from "effect";
import { createCloudflareWorkerAdapters } from "./adapters/cloudflare/worker_adapters.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./adapters/cloudflare/cloudflare_environment.js";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type { EvaluationRunRepository } from "./evaluation_run_repository.js";
import type { RetryDispatcher } from "./retry_dispatcher.js";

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

export const recoverExpiredRuns = async (
  repository: EvaluationRunRepository,
  dispatcher: RetryDispatcher,
) => {
  await repository.recoverExpiredAttempts(recoveryBatchSize, maximumAttempts);
  const pending = await repository.claimPendingRetryDispatches(
    retryDispatchBatchSize,
    retryDispatchLeaseDurationSeconds,
  );

  for (const dispatch of pending) {
    try {
      await dispatcher.dispatch(dispatch.message);
      await repository.markRetryDispatchPublished(
        dispatch.outboxId,
        dispatch.claimToken,
      );
    } catch {
      return;
    }
  }
};

const runQueueBatch = async (
  batch: MessageBatch<unknown>,
  env: CloudflareEvaluationWorkerEnvironment,
) => {
  const adapters = createCloudflareWorkerAdapters(env);
  const { evaluationRuns: repository } = adapters;
  const runtime = ManagedRuntime.make(EvaluationRunConsumer.layer(repository));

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
    await recoverExpiredRuns(adapters.evaluationRuns, adapters.retryDispatcher);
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
