import { Effect, ManagedRuntime } from "effect";
import { createCloudflareWorkerAdapters } from "./adapters/cloudflare/worker_adapters.js";
import type { CloudflareEvaluationWorkerEnvironment } from "./adapters/cloudflare/cloudflare_environment.js";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type { LoadedEvaluationRun } from "./evaluation_run_consumer.js";

type EvaluationRunQueueDelivery = Pick<Message<unknown>, "body">;

type EvaluationRunBatch = {
  messages: readonly EvaluationRunQueueDelivery[];
};

export const handleBatch = Effect.fn("EvaluationWorker.handleBatch")(function* (
  batch: EvaluationRunBatch,
) {
  const consumer = yield* EvaluationRunConsumer;
  return yield* consumer.consume(batch.messages.map(({ body }) => body));
});

export default {
  queue: async (
    batch: MessageBatch<unknown>,
    env: CloudflareEvaluationWorkerEnvironment,
  ) => {
    const adapters = createCloudflareWorkerAdapters(env);
    const { evaluationRuns: repository } = adapters;
    const runtime = ManagedRuntime.make(
      EvaluationRunConsumer.layer(repository),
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
  },
};

export type { LoadedEvaluationRun };
