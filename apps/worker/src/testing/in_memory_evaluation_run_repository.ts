import type {
  EvaluationRunAttemptResult,
  EvaluationRunQueueMessage,
} from "@api-agent-inspector/shared";
import type {
  ClaimedEvaluationRun,
  ClaimedRetryDispatches,
  EvaluationRunClaimOutcome,
  EvaluationRunExecutionPhase,
  EvaluationRunRepository,
} from "../run/repository.js";

export interface ClaimCall {
  message: EvaluationRunQueueMessage;
  leaseDurationSeconds: number;
}

export interface PublishedRetryDispatch {
  outboxId: number;
  claimToken: string;
}

export interface RenewLeaseCall {
  claim: ClaimedEvaluationRun;
  leaseDurationSeconds: number;
}

export interface InMemoryEvaluationRunRepositoryOptions {
  claimOutcome?: EvaluationRunClaimOutcome;
  persistResult?: boolean;
  recoveredAttempts?: number;
  pendingRetryDispatches?: ClaimedRetryDispatches;
  renewLeaseOutcomes?: boolean[];
}

const emptyRetryDispatches: ClaimedRetryDispatches = {
  pending: [],
  quarantinedOutboxIds: [],
};

export class InMemoryEvaluationRunRepository implements EvaluationRunRepository {
  readonly claimCalls: ClaimCall[] = [];
  readonly phases: EvaluationRunExecutionPhase[] = [];
  readonly results: EvaluationRunAttemptResult[] = [];
  readonly publishedRetryDispatches: PublishedRetryDispatch[] = [];
  readonly renewLeaseCalls: RenewLeaseCall[] = [];
  closeCalls = 0;

  claimOutcome: EvaluationRunClaimOutcome;
  persistResult: boolean;
  recoveredAttempts: number;
  pendingRetryDispatches: ClaimedRetryDispatches;
  renewLeaseOutcomes: boolean[];

  constructor(options: InMemoryEvaluationRunRepositoryOptions = {}) {
    this.claimOutcome = options.claimOutcome ?? { kind: "not_claimable" };
    this.persistResult = options.persistResult ?? true;
    this.recoveredAttempts = options.recoveredAttempts ?? 0;
    this.pendingRetryDispatches =
      options.pendingRetryDispatches ?? emptyRetryDispatches;
    this.renewLeaseOutcomes = [...(options.renewLeaseOutcomes ?? [])];
  }

  async claim(
    message: EvaluationRunQueueMessage,
    leaseDurationSeconds: number,
  ): Promise<EvaluationRunClaimOutcome> {
    this.claimCalls.push({ message, leaseDurationSeconds });
    return this.claimOutcome;
  }

  async transitionRunPhase(
    _claim: ClaimedEvaluationRun,
    phase: EvaluationRunExecutionPhase,
  ): Promise<boolean> {
    this.phases.push(phase);
    return true;
  }

  async renewLease(
    claim: ClaimedEvaluationRun,
    leaseDurationSeconds: number,
  ): Promise<boolean> {
    this.renewLeaseCalls.push({ claim, leaseDurationSeconds });
    return this.renewLeaseOutcomes.shift() ?? true;
  }

  async completeAttempt(
    _claim: ClaimedEvaluationRun,
    result: EvaluationRunAttemptResult,
  ): Promise<boolean> {
    this.results.push(result);
    return this.persistResult;
  }

  async recoverExpiredAttempts(): Promise<number> {
    return this.recoveredAttempts;
  }

  async claimPendingRetryDispatches(): Promise<ClaimedRetryDispatches> {
    return this.pendingRetryDispatches;
  }

  async markRetryDispatchPublished(
    outboxId: number,
    claimToken: string,
  ): Promise<boolean> {
    this.publishedRetryDispatches.push({ outboxId, claimToken });
    return true;
  }

  async close(): Promise<void> {
    this.closeCalls += 1;
  }
}
