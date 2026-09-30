import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import { Context, Effect, Layer } from "effect";
import { parseEvaluationRunQueueMessage } from "./evaluation_run_queue_message_parser.js";
import type { EvaluationRunRepository } from "./evaluation_run_repository.js";
import type { PersistedEvaluationRun } from "./evaluation_run_repository.js";

export type LoadedEvaluationRun = {
  message: EvaluationRunQueueMessage;
  persistedRun: PersistedEvaluationRun;
};

const getSafeErrorCode = (cause: unknown): string | null => {
  if (
    typeof cause === "object" &&
    cause !== null &&
    "code" in cause &&
    typeof cause.code === "string" &&
    /^[A-Za-z0-9_]{1,32}$/.test(cause.code)
  ) {
    return cause.code;
  }

  return null;
};

export class EvaluationRunConsumer extends Context.Service<
  EvaluationRunConsumer,
  {
    consume: (
      messages: ReadonlyArray<unknown>,
    ) => Effect.Effect<ReadonlyArray<LoadedEvaluationRun>, Error>;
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

          const loadedRuns: LoadedEvaluationRun[] = [];
          for (const message of validatedMessages) {
            const persistedRun = yield* Effect.tryPromise({
              try: () =>
                repository.loadByInternalIdAndTenant(
                  message.runInternalId,
                  message.tenantId,
                ),
              catch: (cause) => {
                const code = getSafeErrorCode(cause);
                return new Error("Failed to load persisted evaluation run", {
                  ...(code === null ? {} : { cause: { code } }),
                });
              },
            });

            if (
              persistedRun === null ||
              persistedRun.runId !== message.runId ||
              persistedRun.evaluationId !== message.evaluationId ||
              persistedRun.runTenantId !== message.tenantId ||
              persistedRun.evaluationTenantId !== message.tenantId
            ) {
              return yield* Effect.fail(
                new Error(
                  "Evaluation run queue message does not match persisted state",
                ),
              );
            }

            yield* Effect.logInfo("Consumed evaluation run queue message", {
              evaluationId: message.evaluationId,
              runId: message.runId,
              attempt: message.attempt,
            });
            loadedRuns.push({ message, persistedRun });
          }

          return loadedRuns;
        }),
      }),
    );
  }
}
