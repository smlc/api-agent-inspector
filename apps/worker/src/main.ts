import { Effect, ManagedRuntime } from "effect";
import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";

export type { EvaluationRunQueueMessage };

type EvaluationRunQueueDelivery = Pick<
  Message<EvaluationRunQueueMessage>,
  "body"
>;

type EvaluationRunBatch = {
  messages: readonly EvaluationRunQueueDelivery[];
};

export const handleBatch = Effect.fn("EvaluationWorker.handleBatch")(
  function* (batch: EvaluationRunBatch) {
    const consumer = yield* EvaluationRunConsumer;
    yield* consumer.consume(batch.messages.map(({ body }) => body));
  },
);

const makeRuntime = () => ManagedRuntime.make(EvaluationRunConsumer.layer);

export default {
  queue: async (batch: MessageBatch<EvaluationRunQueueMessage>) => {
    const runtime = makeRuntime();

    try {
      await runtime.runPromise(handleBatch(batch));
    } finally {
      await runtime.dispose();
    }
  },
};
