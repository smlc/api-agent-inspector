import { Context, Effect, Schema } from "effect";
import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";

export interface QueueMessageRequest {
  body: EvaluationRunQueueMessage;
}

export class QueuePublishError extends Schema.TaggedError<QueuePublishError>()(
  "QueuePublishError",
  { cause: Schema.Defect() },
) {}

export class QueuePublisher extends Context.Service<
  QueuePublisher,
  {
    sendBatch: (
      messages: ReadonlyArray<QueueMessageRequest>,
    ) => Effect.Effect<void, QueuePublishError>;
  }
>()("dispatch-worker/QueuePublisher") {}
