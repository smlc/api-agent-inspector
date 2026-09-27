import { Context, Effect, Schema } from "effect";

export interface EvaluationRunQueueMessage {
  evaluationId: string;
  runId: string;
  attempt: number;
}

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
