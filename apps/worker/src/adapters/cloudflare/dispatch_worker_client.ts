import type {
  DispatchEvaluationRequest,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import { dispatchRequestPath } from "@api-agent-inspector/shared";
import type { RetryDispatcher } from "../../run/retry_dispatcher.js";

export class DispatchWorkerClient implements RetryDispatcher {
  constructor(
    private readonly dispatchWorker: Fetcher,
    private readonly serviceToken: string,
  ) {}

  async dispatch(message: EvaluationRunQueueMessage): Promise<void> {
    const request: DispatchEvaluationRequest = {
      evaluationId: message.evaluationId,
      tenantId: message.tenantId,
      runs: [
        {
          runId: message.runId,
          runInternalId: message.runInternalId,
          attempt: message.attempt,
        },
      ],
    };
    const response = await this.dispatchWorker.fetch(
      `https://dispatch.internal${dispatchRequestPath}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.serviceToken}`,
        },
        body: JSON.stringify(request),
      },
    );

    if (!response.ok) {
      throw new Error(
        `Dispatch Worker rejected retry with status ${response.status}`,
      );
    }
  }
}
