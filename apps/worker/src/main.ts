import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";

export type { EvaluationRunQueueMessage };

type EvaluationRunQueueDelivery = Pick<
  Message<EvaluationRunQueueMessage>,
  "body"
>;

type EvaluationRunBatch = {
  messages: readonly EvaluationRunQueueDelivery[];
};

export function consumeEvaluationRuns(batch: EvaluationRunBatch) {
  for (const message of batch.messages) {
    const { evaluationId, runId, attempt } = message.body;

    console.info("Consumed evaluation run queue message", {
      evaluationId,
      runId,
      attempt,
    });
  }
}

export default {
  queue: consumeEvaluationRuns,
};
