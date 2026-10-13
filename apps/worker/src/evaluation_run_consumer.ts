import type {
  EvaluationRunAttemptOutcome,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import { Context, Effect, Layer } from "effect";
import { parseEvaluationRunQueueMessage } from "./evaluation_run_queue_message_parser.js";
import type { EvaluationRunOrchestrator } from "./evaluation_run_orchestrator.js";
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
  outcome: ConsumableClaimOutcome | "fenced" | EvaluationRunAttemptOutcome;
};

const runLeaseDurationSeconds = 120;

export interface EvaluationRunConsumerDeps {
  repository: EvaluationRunRepository;
  orchestrator: EvaluationRunOrchestrator;
}

export class EvaluationRunConsumer extends Context.Service<
  EvaluationRunConsumer,
  {
    consume: (
      messages: ReadonlyArray<unknown>,
    ) => Effect.Effect<ReadonlyArray<EvaluationRunConsumptionResult>, Error>;
  }
>()("evaluation-worker/EvaluationRunConsumer") {
  static layer(deps: EvaluationRunConsumerDeps) {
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
              try: () =>
                deps.repository.claim(message, runLeaseDurationSeconds),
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

            const execution = yield* deps.orchestrator
              .execute(claimOutcome.claim)
              .pipe(
                Effect.mapError((error) =>
                  asSafeError("Failed to execute evaluation run", error.cause),
                ),
              );

            if (execution.cleanupFailures.length > 0) {
              yield* Effect.logError("Evaluation run cleanup failed", {
                evaluationId: message.evaluationId,
                runId: message.runId,
                attempt: message.attempt,
                resources: execution.cleanupFailures,
              });
            }

            const outcome = execution.persisted
              ? execution.result.outcome
              : "fenced";
            yield* Effect.logInfo("Executed evaluation run queue message", {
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
