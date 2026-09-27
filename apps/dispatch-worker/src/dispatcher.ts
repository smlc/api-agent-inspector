import { Context, Effect, Layer } from "effect";
import type { DispatchEvaluationRequest } from "@api-agent-inspector/shared";

export class Dispatcher extends Context.Service<
  Dispatcher,
  {
    dispatch: (request: DispatchEvaluationRequest) => Effect.Effect<void>;
  }
>()("dispatch-worker/Dispatcher") {
  static readonly layer = Layer.succeed(
    Dispatcher,
    Dispatcher.of({
      dispatch: (request) =>
        Effect.gen(function* () {
          yield* Effect.logInfo(
            `received dispatch request: ${JSON.stringify(request)}`,
          );
        }),
    }),
  );
}
