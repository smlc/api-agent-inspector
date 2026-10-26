import { Data, Effect } from "effect";

export class EvaluationRunLeaseLost extends Data.TaggedError(
  "EvaluationRunLeaseLost",
)<{ readonly reason: "renewal_rejected" }> {}

export const renewLeaseUntilLost = (
  renew: () => Promise<boolean>,
  intervalMs: number,
  logFields: Record<string, unknown> = {},
): Effect.Effect<never, EvaluationRunLeaseLost> =>
  Effect.forever(
    Effect.sleep(intervalMs).pipe(
      Effect.andThen(
        Effect.tryPromise({ try: renew, catch: (cause) => cause }).pipe(
          Effect.catch(() =>
            Effect.logWarning("run.lease.renewal_failed", logFields).pipe(
              Effect.map(() => true),
            ),
          ),
        ),
      ),
      Effect.flatMap((renewed) =>
        renewed
          ? Effect.void
          : Effect.fail(
              new EvaluationRunLeaseLost({ reason: "renewal_rejected" }),
            ),
      ),
    ),
  );
