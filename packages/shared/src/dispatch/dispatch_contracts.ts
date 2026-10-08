export const dispatchRequestPath = "/internal/dispatch";

export interface DispatchRunRequest {
  runId: string;
  runInternalId: number;
  attempt: number;
}

export interface DispatchEvaluationRequest {
  evaluationId: string;
  tenantId: string;
  runs: DispatchRunRequest[];
}

export interface EvaluationRunQueueMessage extends DispatchRunRequest {
  evaluationId: string;
  tenantId: string;
}
