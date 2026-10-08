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
