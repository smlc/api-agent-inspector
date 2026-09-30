import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import { Context, Effect, Layer } from "effect";

export class EvaluationRunConsumer extends Context.Service<
  EvaluationRunConsumer,
  {
    consume: (
      messages: ReadonlyArray<EvaluationRunQueueMessage>,
    ) => Effect.Effect<void>;
  }
>()("evaluation-worker/EvaluationRunConsumer") {
  static readonly layer = Layer.succeed(
    EvaluationRunConsumer,
    EvaluationRunConsumer.of({
      consume: Effect.fn("EvaluationRunConsumer.consume")(function* (
        messages: ReadonlyArray<EvaluationRunQueueMessage>,
      ) {
        for (const { evaluationId, runId, attempt } of messages) {
          yield* Effect.logInfo("Consumed evaluation run queue message", {
            evaluationId,
            runId,
            attempt,
          });
        }
      }),
    }),
  );
}
