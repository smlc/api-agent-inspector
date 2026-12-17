# Logging

How to log in this repo, and how to prove a change logs what it should. Read this before adding or changing a log line.

The goal is one question answerable from logs: **which steps did this evaluation go through?** Every evaluation-related line carries one ID, `evaluationId`, so one search returns the whole trail across the API, the Dispatch Worker, and the Evaluation Worker.

Wide events and sampling are out of scope for now.

## Rules

- **Message = event name.** The log message is the event, in `<area>.<step>[.<outcome>]` form, lowercase, dotted, stable. Put details in fields, not in the message text. Examples: `evaluation.dispatch.failed`, `run.lease.renewal_failed`.
- **Always include the IDs.** Every line about an evaluation carries `evaluationId`. A line about a run also carries `runId` and `attempt`. Use `public_id` values only (`eval_…`, `run_…`), never the auto-increment `id` (AGENTS.md, Public and internal IDs).
- **Never log secrets or task content.** No credentials, service tokens, prompts, task text, or agent output. Tenant UUIDs are not needed on these lines; leave them out.
- **Outcome in the name, reason in a field.** Use `.failed`, `.skipped`, or `.finished` as the step suffix. Put `reason`, `status`, `errorCode`, or `failureCategory` in the fields.
- **Level by severity.** `info` for a normal step. `warn` for a recoverable problem, such as a lease renewal that will be retried. `error` for a step that failed and is not retried (`logError` / `logger.error`).
- **One line per step.** Don't repeat the same fact from two layers. Dispatch failures are logged once, in the service that owns the step.

## Current event catalog

The code is authoritative. Find the current names with `grep -rn "evaluation\.\|dispatch\.\|run\." apps --include=*.ts | grep -v test`.

| Stage             | Events                                                                                                         | Where                                           |
| ----------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Created           | `evaluation.created`                                                                                           | API `CreateEvaluationService`                   |
| Dispatch          | `evaluation.dispatch.requested`, `evaluation.dispatch.accepted`, `evaluation.dispatch.failed`                  | API `DispatchEvaluationService`                 |
| Ingress           | `dispatch.received`, `dispatch.published`, `dispatch.publish_failed`                                           | Dispatch Worker `index.ts`, `dispatcher.ts`     |
| Queue and claim   | `run.received`, `run.claimed`, `run.skipped` (reason)                                                          | Evaluation Worker `run/index.ts`                |
| Execution         | `run.sandbox.created`, `run.harness.started`, `run.harness.finished`                                           | `run/orchestrator.ts`                           |
| Connection        | `run.connection.rejected` (reason, failureMode, causeName)                                                     | `run/orchestrator.ts`                           |
| Credentials       | `run.provider_credential.rejected` (reason)                                                                    | `run/orchestrator.ts`                           |
| Teardown          | `run.cleanup.finished`, `run.cleanup.failed`                                                                   | `run/orchestrator.ts`                           |
| Outcome           | `run.finished` (outcome, persisted)                                                                            | `run/index.ts`                                  |
| Lease and failure | `run.lease.lost`, `run.lease.renewal_failed`, `run.attempt.failed`                                             | `run/orchestrator.ts`, `run/lease_renewal.ts`   |
| Evidence          | `run.evidence.failure_collection_failed` (causeName)                                                           | `run/orchestrator.ts`                           |
| Egress recording  | `run.egress.diagnostics` (reason)                                                                              | `run/orchestrator.ts`                           |
| Egress recording  | `egress.recording_failed`, `egress.recording_capped`, `egress.body_truncated` (console.warn, scope IDs)        | `adapters/cloudflare/sandbox_egress_gateway.ts` |
| Egress recording  | `egress.catch_all_registration_failed`, `egress.ca_trust_failed` (console.warn, scope IDs)                     | `adapters/cloudflare/sandbox_egress.ts`         |
| Recovery          | `run.recovery.finished`, `run.retry_dispatched`, `run.retry_dispatch.failed`, `run.retry_dispatch.quarantined` | `run/recovery.ts`                               |

Recovery logs counts only (`run.recovery.finished`). Per-run recovery lines need the repository to return identities (see Known gaps).

## How to log in each runtime

### API (`apps/api`, AdonisJS + Pino)

Import the default logger from `@adonisjs/core/services/logger`. Pass fields first, message second:

```ts
logger.info(
  { evaluationId: evaluation.publicId, runCount: runs.length },
  "evaluation.created",
);
logger.error(
  { evaluationId, status: response.status },
  "evaluation.dispatch.failed",
);
```

Log from services, not controllers. Controllers translate results to responses; the step belongs to the service that does the work (AGENTS.md, The boundary).

### Workers (`apps/worker`, `apps/dispatch-worker`, Effect 4)

Use `Effect.logInfo` / `logWarning` / `logError` with the event name first, then the fields object:

```ts
yield * Effect.logInfo("run.claimed", runLogFields(message));
yield *
  Effect.logError("run.cleanup.failed", {
    ...runLogFields(claim.message),
    resources,
  });
```

In the Evaluation Worker, build run identity fields with `runLogFields` from `apps/worker/src/run/log_fields.ts`. Don't hand-write the three fields. Helpers that have no ID in scope (for example `renewLeaseUntilLost`) take a `logFields` argument from the caller.

## Adding a new step

1. Pick the stage and a name that fits the catalog. Reuse an existing area prefix.
2. Add the line where the step happens, with the IDs in scope.
3. Add a test that asserts the step appears under the ID (see Verifying). A step with no test is not verified.
4. Update the catalog table above, and the PR's step list if one is open.

## Verifying logs

Logs are verified with tests first, then with a real run. The dev log is not reliable enough to be the proof.

### 1. Tests (always)

Each runtime has a capture helper. Use it instead of reading the console by hand.

| Runtime                    | Helper                                                                | Use                                                                                                                                                                                                   |
| -------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API (Japa)                 | `apps/api/tests/helpers/log_capture.ts` → `captureLogEntries()`       | Wraps the logger's `info` and `error`. Call `restore()` in `finally`. Filter `entries` by `fields.evaluationId`. See `evaluations.spec.ts`, "logs the dispatch steps under the evaluation public id". |
| Evaluation Worker (Vitest) | `apps/worker/src/testing/effect_log_capture.ts` → `captureRunSteps()` | Spies on `console.log` and `console.error`, which the Effect default logger writes to. `steps()` returns `run.*` lines in order. See `evaluation_run_executor.test.ts`.                               |
| Dispatch Worker (Vitest)   | `captureLogs()` in `apps/dispatch-worker/tests/index.spec.ts`         | Same console-spy pattern, `dispatch.*` lines. Local to that file; move it to a shared helper if a second test file needs it.                                                                          |

Assert exact sequences with `toEqual`, and assert IDs with `objectContaining`. A passing test that only checks that "something was logged" proves nothing.

Commands (from the repo root):

```sh
pnpm --filter api exec node ace test functional --files tests/functional/evaluations.spec.ts
pnpm --filter @api-agent-inspector/worker exec vitest run src/run
pnpm --filter @api-agent-inspector/dispatch-worker exec vitest run
```

### 2. A real trail (for any change that touches a flow)

Use the self-verification skill (`.opencode/skill/self-verification/SKILL.md`). The `evaluations.new.start` flow submits an evaluation through the dashboard and reaches the Dispatch Worker.

1. Start the Dispatch Worker on a free port, not 8787 if something else holds it: `apps/dispatch-worker` → `npx wrangler dev --port 8790`. Redirect output to a file so you can grep it.
2. Start the API on a free port and point it at that worker: `DISPATCH_WORKER_URL=http://localhost:8790 node .opencode/skill/self-verification/scripts/verify.mjs app start --port 3334`. Confirm `verify.mjs doctor --base-url http://localhost:3334` is ready. Note the dev HMR caveat below.
3. Run the flows: `verify.mjs auth`, then `feature overview.get-started --flow create-api --allow-mutating`, then `feature evaluations.new --flow start --allow-mutating`. Both take `--base-url http://localhost:3334`.
4. Get the ID: `verify.mjs db "select public_id from evaluations order by id desc limit 1"`.
5. Grep every log source for that ID:
   - API: `verify.mjs app logs --grep <id>`, or the log file the app writes.
   - Dispatch Worker: grep the `wrangler dev` output file.
   - Evaluation Worker: grep its `wrangler dev` output or Local Explorer logs, if running.
6. Expect the trail from the catalog table, in order, with the same `evaluationId` on every line.
7. Attach the bundle path (`apps/api/tmp/self-verify/<run>/`, gitignored) and the grep output to the PR or Linear issue.
8. Stop what you started: `verify.mjs app stop`, and stop your `wrangler dev`. Leave the user's server alone. Evidence bundles survive cleanup.

### Evaluation Worker run steps

Run steps need a live consumer, which needs Docker for the sandbox. Without it, the `run.*` trail is verified only by Vitest. Say so in the PR. Full local run instructions are in `docs/local-dev-runbook.md`.

## Gotchas

- **HMR dev drops request logs.** `node ace serve --hmr` may not write request-time `logger` output to `app.log` (runbook, Dispatch flow local dev). Verify with tests or with plain `node ace serve`. Plain `node ace serve` boots reliably. The HMR supervisor has also crashed on boot with `ERR_INVALID_RETURN_PROPERTY_VALUE`. That's a loader issue, not a logging issue.
- **Stale workers keep old logs.** A `wrangler dev` started before your change keeps the old code. Restart it before you verify.
- **Port 8787 may be taken** by someone else's dispatch worker. Use another port, and never kill a process you didn't start.
- **Effect 4 prints objects.** Field objects appear after the message in `wrangler dev` output, so grep the ID, not the message text.
- **Wrangler local tracing.** `wrangler dev` also exposes logs through Local Explorer (see `docs/local-dev-runbook.md`, Local logs, traces, and metrics). Use it for SQL over logs when the terminal output is too noisy.

## Known gaps

- **Recovered attempts are count-only.** `PostgresEvaluationRunRepository.recoverExpiredAttempts` returns a number, so the cron can't say which runs it recovered. Changing it to return identities would change the repository contract and the Postgres integration tests.
- **Evaluation Worker run steps lack an end-to-end verification.** They need a Docker sandbox run.
- **No log-based alerts or dashboards** are defined in the repo. Check any external alert rules before renaming an event.
