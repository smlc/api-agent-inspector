import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";

export interface RetryDispatcher {
  dispatch(message: EvaluationRunQueueMessage): Promise<void>;
}
