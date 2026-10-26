import { Context, Effect, Layer } from "effect";
import type { DispatchEvaluationRequest } from "@api-agent-inspector/shared";
import { QueuePublisher, type QueuePublishError } from "./queue_publisher.js";

const queueBatchSize = 100;

export class Dispatcher extends Context.Service<
  Dispatcher,
  {
    dispatch: (
      request: DispatchEvaluationRequest,
    ) => Effect.Effect<void, QueuePublishError>;
  }
>()("dispatch-worker/Dispatcher") {
  static readonly layer = Layer.effect(
    Dispatcher,
    Effect.gen(function* () {
      const queuePublisher = yield* QueuePublisher;

      const dispatch = Effect.fn("Dispatcher.dispatch")(function* (
        request: DispatchEvaluationRequest,
      ) {
        const messages = request.runs.map(
          ({ runId, runInternalId, attempt }) => ({
            body: {
              evaluationId: request.evaluationId,
              tenantId: request.tenantId,
              runId,
              runInternalId,
              attempt,
            },
          }),
        );

        for (
          let offset = 0;
          offset < messages.length;
          offset += queueBatchSize
        ) {
          yield* queuePublisher.sendBatch(
            messages.slice(offset, offset + queueBatchSize),
          );
        }

        yield* Effect.logInfo("dispatch.published", {
          evaluationId: request.evaluationId,
          runCount: messages.length,
        });
      });

      return Dispatcher.of({ dispatch });
    }),
  );
}
