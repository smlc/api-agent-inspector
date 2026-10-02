import type {
  EvaluationRunAttemptResult,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import { Context, Effect, Layer } from "effect";
import { parseEvaluationRunQueueMessage } from "./evaluation_run_queue_message_parser.js";
import type {
  EvaluationRunRepository,
  EvaluationRunClaimOutcome,
} from "./evaluation_run_repository.js";
import { asSafeError } from "./safe_error.js";

type ConsumableClaimOutcome = Exclude<
  EvaluationRunClaimOutcome,
  { kind: "claimed" }
>["kind"];

export type EvaluationRunConsumptionResult = {
  message: EvaluationRunQueueMessage;
  outcome: ConsumableClaimOutcome | "skipped" | "fenced";
};

const runLeaseDurationSeconds = 120;
const mockAttemptResult: EvaluationRunAttemptResult = {
  outcome: "skipped",
  reason: "sandbox_execution_out_of_scope",
};

export class EvaluationRunConsumer extends Context.Service<
  EvaluationRunConsumer,
  {
    consume: (
      messages: ReadonlyArray<unknown>,
    ) => Effect.Effect<ReadonlyArray<EvaluationRunConsumptionResult>, Error>;
  }
>()("evaluation-worker/EvaluationRunConsumer") {
  static layer(repository: EvaluationRunRepository) {
    return Layer.succeed(
      EvaluationRunConsumer,
      EvaluationRunConsumer.of({
        consume: Effect.fn("EvaluationRunConsumer.consume")(function* (
          messages: ReadonlyArray<unknown>,
        ) {
          const validatedMessages: EvaluationRunQueueMessage[] = [];
          for (const body of messages) {
            const message = parseEvaluationRunQueueMessage(body);
            if (!message) {
              return yield* Effect.fail(
                new Error("Invalid evaluation run queue message"),
              );
            }
            validatedMessages.push(message);
          }

          const outcomes: EvaluationRunConsumptionResult[] = [];
          for (const message of validatedMessages) {
            const claimOutcome = yield* Effect.tryPromise({
              try: () => repository.claim(message, runLeaseDurationSeconds),
              catch: (cause) =>
                asSafeError(
                  "Failed to claim persisted evaluation run",
                  cause,
                ),
            });

            if (claimOutcome.kind !== "claimed") {
              yield* Effect.logInfo("Ignored evaluation run queue message", {
                evaluationId: message.evaluationId,
                runId: message.runId,
                attempt: message.attempt,
                reason: claimOutcome.kind,
              });
              outcomes.push({ message, outcome: claimOutcome.kind });
              continue;
            }

            const completed = yield* Effect.tryPromise({
              try: () =>
                repository.completeSkipped(
                  claimOutcome.claim,
                  mockAttemptResult,
                ),
              catch: (cause) =>
                asSafeError(
                  "Failed to persist evaluation run attempt result",
                  cause,
                ),
            });

            const outcome = completed ? "skipped" : "fenced";
            yield* Effect.logInfo("Handled evaluation run queue message", {
              evaluationId: message.evaluationId,
              runId: message.runId,
              attempt: message.attempt,
              outcome,
            });
            outcomes.push({ message, outcome });
          }

          return outcomes;
        }),
      }),
    );
  }
}
