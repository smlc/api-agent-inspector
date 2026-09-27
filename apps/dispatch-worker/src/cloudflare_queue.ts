import { Effect, Layer } from "effect";
import {
  QueuePublishError,
  QueuePublisher,
  type QueueMessageRequest,
  type EvaluationRunQueueMessage,
} from "./queue_publisher.js";

type QueueBinding = Pick<Queue<EvaluationRunQueueMessage>, "sendBatch">;

export const makeCloudflareQueueLayer = (queue: QueueBinding) =>
  Layer.succeed(
    QueuePublisher,
    QueuePublisher.of({
      sendBatch: (messages: ReadonlyArray<QueueMessageRequest>) =>
        Effect.tryPromise({
          try: async () => {
            await queue.sendBatch(messages);
          },
          catch: (cause) => new QueuePublishError({ cause }),
        }),
    }),
  );
