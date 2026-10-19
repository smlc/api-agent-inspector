import type {
  EvaluationRunAttemptOutcome,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { asSafeError } from "../safe_error.js";
import { runLeaseDurationSeconds } from "./execution_budget.js";
import { parseEvaluationRunQueueMessage } from "./message_parser.js";
import type { EvaluationRunOrchestrator } from "./orchestrator.js";
import { recoverExpiredRuns } from "./recovery.js";
import type {
  EvaluationRunClaimOutcome,
  EvaluationRunRepository,
} from "./repository.js";
import type { RetryDispatcher } from "./retry_dispatcher.js";

type ConsumableClaimOutcome = Exclude<
  EvaluationRunClaimOutcome,
  { kind: "claimed" }
>["kind"];

export type EvaluationRunConsumptionResult = {
  message: EvaluationRunQueueMessage;
  outcome: ConsumableClaimOutcome | "fenced" | EvaluationRunAttemptOutcome;
};

export type RunOrchestrator = Pick<EvaluationRunOrchestrator, "execute">;

export interface EvaluationRunExecutorDeps {
  repository: EvaluationRunRepository;
  retryDispatcher: RetryDispatcher;
  orchestrator: RunOrchestrator;
}

export interface RunExecutor {
  consume(
    messages: ReadonlyArray<unknown>,
  ): Promise<ReadonlyArray<EvaluationRunConsumptionResult>>;
  recover(): Promise<void>;
  close(): Promise<void>;
}

const consume = Effect.fn("EvaluationRunExecutor.consume")(function* (
  deps: EvaluationRunExecutorDeps,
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
      try: () => deps.repository.claim(message, runLeaseDurationSeconds),
      catch: (cause) =>
        asSafeError("Failed to claim persisted evaluation run", cause),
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

    const outcome = execution.persisted ? execution.result.outcome : "fenced";
    yield* Effect.logInfo("Executed evaluation run queue message", {
      evaluationId: message.evaluationId,
      runId: message.runId,
      attempt: message.attempt,
      outcome,
    });
    outcomes.push({ message, outcome });
  }

  return outcomes;
});

export class EvaluationRunExecutor implements RunExecutor {
  constructor(private readonly deps: EvaluationRunExecutorDeps) {}

  async consume(
    messages: ReadonlyArray<unknown>,
  ): Promise<ReadonlyArray<EvaluationRunConsumptionResult>> {
    return await Effect.runPromise(consume(this.deps, messages));
  }

  async recover(): Promise<void> {
    await Effect.runPromise(
      recoverExpiredRuns(this.deps.repository, this.deps.retryDispatcher),
    );
  }

  async close(): Promise<void> {
    await this.deps.repository.close();
  }
}
