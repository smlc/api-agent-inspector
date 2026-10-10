import type {
  EvaluationConfigurationSnapshot,
  EvaluationRunAttemptResult,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";

export type PersistedEvaluationRun = {
  runId: string;
  evaluationId: string;
  runInternalId: number;
  runTenantId: string;
  evaluationTenantId: string;
  status: string;
  configurationSnapshot: EvaluationConfigurationSnapshot;
};

export type ClaimedEvaluationRun = {
  message: EvaluationRunQueueMessage;
  persistedRun: PersistedEvaluationRun;
  attemptId: number;
  fencingToken: string;
  leaseExpiresAt: string;
};

export type EvaluationRunClaimOutcome =
  | { kind: "claimed"; claim: ClaimedEvaluationRun }
  | { kind: "already_active" }
  | { kind: "already_terminal" }
  | { kind: "stale" }
  | { kind: "unknown_run" }
  | { kind: "invalid_snapshot" }
  | { kind: "attempt_out_of_range" }
  | { kind: "not_claimable" };

export type PendingRetryDispatch = {
  outboxId: number;
  claimToken: string;
  message: EvaluationRunQueueMessage;
};

export type ClaimedRetryDispatches = {
  pending: PendingRetryDispatch[];
  quarantinedOutboxIds: number[];
};

export interface EvaluationRunRepository {
  claim(
    message: EvaluationRunQueueMessage,
    leaseDurationSeconds: number,
  ): Promise<EvaluationRunClaimOutcome>;
  completeSkipped(
    claim: ClaimedEvaluationRun,
    result: EvaluationRunAttemptResult,
  ): Promise<boolean>;
  recoverExpiredAttempts(
    batchSize: number,
    maxAttempts: number,
  ): Promise<number>;
  claimPendingRetryDispatches(
    batchSize: number,
    leaseDurationSeconds: number,
  ): Promise<ClaimedRetryDispatches>;
  markRetryDispatchPublished(
    outboxId: number,
    claimToken: string,
  ): Promise<boolean>;
  close(): Promise<void>;
}
