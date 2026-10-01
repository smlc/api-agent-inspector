export const evaluationAgentIds = ["codex", "claude-code", "opencode"] as const;
export type EvaluationAgentId = (typeof evaluationAgentIds)[number];

export const evaluationAreaIds = ["core", "sdk", "errors", "webhooks"] as const;
export type EvaluationAreaId = (typeof evaluationAreaIds)[number];

export const evaluationAuthMethods = [
  "bearer_token",
  "api_key",
  "basic_auth",
] as const;
export type EvaluationAuthMethod = (typeof evaluationAuthMethods)[number];

export const webhookTriggers = ["sandbox_transaction", "manual_url"] as const;
export type WebhookTrigger = (typeof webhookTriggers)[number];

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface EvaluationConfigurationSnapshot {
  apiId: string;
  apiVersion: string;
  agentIds: EvaluationAgentId[];
  areaIds: EvaluationAreaId[];
  taskKeys: string[];
  sdk: {
    name: string;
    version: string;
  };
  authentication: {
    method: EvaluationAuthMethod;
  };
  sandbox: {
    url: string;
  };
  webhook: {
    event: string;
    trigger: WebhookTrigger;
  } | null;
  scenario: string | null;
}

export interface ArtifactReference {
  storage: "r2";
  key: string;
  contentType: string;
  size: number;
}

export const evaluationStatuses = [
  "queued",
  "provisioning",
  "running",
  "grading",
  "collecting_evidence",
  "completed",
  "failed",
  "timed_out",
  "cancelled",
] as const;
export type EvaluationStatus = (typeof evaluationStatuses)[number];

export const evaluationRunStatuses = [
  "queued",
  "claimed",
  "provisioning",
  "running",
  "grading",
  "completed",
  "skipped",
  "failed",
  "timed_out",
  "cancelled",
] as const;
export type EvaluationRunStatus = (typeof evaluationRunStatuses)[number];

export const evaluationRunAttemptStatuses = [
  "queued",
  "claimed",
  "completed",
  "skipped",
  "failed",
  "timed_out",
  "cancelled",
  "expired",
] as const;
export type EvaluationRunAttemptStatus =
  (typeof evaluationRunAttemptStatuses)[number];

export interface EvaluationRunAttemptResult {
  outcome: "skipped";
  reason: "sandbox_execution_out_of_scope";
}

export interface StatusPeriod<TStatus extends string> {
  status: TStatus;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  durationMs: number | null;
}

export interface CreateEvaluationRequest {
  apiId: string;
  agentIds: EvaluationAgentId[];
  areaIds: EvaluationAreaId[];
  apiVersion: string;
  sdk: {
    name: string;
    version: string;
  };
  authentication: {
    method: EvaluationAuthMethod;
  };
  sandbox: {
    url: string;
  };
  webhook?: {
    event: string;
    trigger: WebhookTrigger;
  };
  scenario?: string;
}

export interface EvaluationRunSummary {
  id: string;
  agentId: EvaluationAgentId;
  taskKey: string;
  status: EvaluationRunStatus;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusPeriod<EvaluationRunStatus>[];
}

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

export interface CreateEvaluationResponse {
  id: string;
  status: EvaluationStatus;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusPeriod<EvaluationStatus>[];
  runCount: number;
  runs: EvaluationRunSummary[];
}
