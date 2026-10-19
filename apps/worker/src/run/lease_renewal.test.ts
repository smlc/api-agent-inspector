import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import {
  leaseRenewalIntervalMs,
  maxAttemptBudgetMs,
} from "./execution_budget.js";
import {
  EvaluationRunLeaseLost,
  renewLeaseUntilLost,
} from "./lease_renewal.js";

describe("leaseRenewalIntervalMs", () => {
  it("renews a third of the way through each lease so two renewals can be missed", () => {
    expect(leaseRenewalIntervalMs(120)).toBe(40_000);
    expect(leaseRenewalIntervalMs(120) * 3).toBeLessThanOrEqual(120_000);
  });

  it("keeps the attempt budget inside the 15 minute Queue invocation cap", () => {
    expect(maxAttemptBudgetMs).toBe(13 * 60 * 1000);
  });
});

describe("renewLeaseUntilLost", () => {
  it("keeps renewing until the renewal is rejected", async () => {
    const renew = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const failure = await Effect.runPromise(
      Effect.flip(renewLeaseUntilLost(renew, 1)),
    );

    expect(failure).toBeInstanceOf(EvaluationRunLeaseLost);
    expect(failure.reason).toBe("renewal_rejected");
    expect(renew).toHaveBeenCalledTimes(3);
  });

  it("treats a transient renewal error as retryable until the lease is rejected", async () => {
    const renew = vi
      .fn<() => Promise<boolean>>()
      .mockRejectedValueOnce(new Error("connection reset"))
      .mockResolvedValueOnce(false);

    const failure = await Effect.runPromise(
      Effect.flip(renewLeaseUntilLost(renew, 1)),
    );

    expect(failure).toBeInstanceOf(EvaluationRunLeaseLost);
    expect(renew).toHaveBeenCalledTimes(2);
  });
});
