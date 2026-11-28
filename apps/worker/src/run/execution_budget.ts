export const runLeaseDurationSeconds = 120;

const leaseRenewalsPerLease = 3;

export const queueInvocationLimitMs = 15 * 60 * 1000;

export const attemptTeardownReserveMs = 2 * 60 * 1000;

export const maxAttemptBudgetMs =
  queueInvocationLimitMs - attemptTeardownReserveMs;

export const failureEvidenceBudgetMs = attemptTeardownReserveMs / 2;

export function leaseRenewalIntervalMs(leaseDurationSeconds: number): number {
  return Math.floor((leaseDurationSeconds * 1000) / leaseRenewalsPerLease);
}
