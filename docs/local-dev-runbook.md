# Local development runbook

Operational detail for running this stack locally and deploying the control plane. Referenced from `AGENTS.md`; load it when a task involves `wrangler dev`, queue dispatch, worker recovery, or a Railway deploy.

## Cloudflare Worker local development

The API dev server's HMR loader requires Node.js `24.22.1` or newer. The older
`24.5.0` runtime can fail while loading CommonJS dependencies through the
customization-hook chain. The repository pins the tested runtime in
`.node-version` and declares the minimum in the root and API package manifests.

```sh
pnpm --filter @api-agent-inspector/dispatch-worker dev    # wrangler dev -> http://localhost:8787 (hot reload, no login needed)
curl http://localhost:8787/                               # exercise the worker
pnpm --filter @api-agent-inspector/dispatch-worker test   # vitest run (fast, no workerd)
cd apps/dispatch-worker && npx wrangler deploy --dry-run  # validate the bundle without deploying
```

- `wrangler dev` runs on real workerd locally; local binding state (future Queues, etc.) persists in `.wrangler/state` — delete that directory to reset.
- `wrangler dev --remote` runs against real Cloudflare bindings (requires `wrangler login`).
- `npx wrangler tail` streams logs from a **deployed** worker only.
- Use `wrangler dev --port <port>` if 8787 is busy; never bind a Worker to 3333, which the user's root `pnpm dev` API owns.
- `neon link` normally pulls branch environment variables, including `DATABASE_URL`, into local `.env`; use `--no-env-pull` for project linking and `neon deploy --no-env-pull` to keep database credentials out of the working tree. Scope Neon MCP configuration with `--project-id <project-id>`.
- If Wrangler cannot find Docker while Docker Desktop is running on macOS, add `/Applications/Docker.app/Contents/Resources/bin` to `PATH` and set `WRANGLER_DOCKER_BIN` to `/Applications/Docker.app/Contents/Resources/bin/docker` for the Wrangler command.
- Root `pnpm dev` starts Compose PostgreSQL, runs API migrations, binds the user API to `http://localhost:3333`, and opens Turbo TUI tiles for PostgreSQL, API, and the combined Dispatch/Evaluation Wrangler session. Keep both Workers in one Wrangler process so the local Queue is shared. Code-agent UI runs use `pnpm --filter api dev:portless` so Portless assigns a worktree-prefixed URL and avoids colliding with the user API.

### Local database migrations and schema drift

Migrations are folded into the original `createTable` files while pre-production (see `AGENTS.md` → _Migrations_). That makes an edited migration invisible to an already-migrated database: `adonis_schema` still records it as run, so root `pnpm dev` logs `migration:run` success and starts the API against the old table shape. The usual symptom is a runtime error such as `column "revoked_at" of relation "api_connections" does not exist` from an `INSERT`/`SELECT` that names a newly folded column.

Recover one of two ways, then regenerate the schema:

```sh
# 1. Clean slate (drops all local data):
docker compose down -v && pnpm dev

# 2. Preserve data: apply the missing DDL by hand, matching the folded migration.
docker compose up --detach --wait postgres
docker compose exec -T postgres psql -U local -d api_agent_inspector
# ...then ALTER TABLE / CREATE INDEX for the newly folded columns.
```

`apps/api/database/schema.ts` is generated from the live database, so an edit to a folded migration must be followed by `node ace schema:generate` (or a `migration:run`, which regenerates it) plus `pnpm exec prettier --write apps/api/database/schema.ts`. Committing the migration without regenerating leaves the schema classes missing the new fields — the same drift that caused the local error.

### Port traps

- `pnpm dev` preflights the API port before touching Docker: if `LOCAL_API_PORT` (default 3333) is busy it exits with the holding pid(s) rather than starting. AdonisJS's `serve` resolves its port through `get-port`, which probes every local interface address and silently falls back to a random port on `EADDRINUSE` — so "the app is not on 3333" is nearly always a stale listener, not a config problem. Inspect with `lsof -nP -iTCP:3333 -sTCP:LISTEN`. Probing only `localhost`/`0.0.0.0` is not enough on macOS: Node sets `SO_REUSEADDR`, so a listener bound to `127.0.0.1` does not block a wildcard bind. Probe each interface address, which is what `dev.mjs` does.
- The API binds `[::1]` (IPv6 loopback) because `HOST=localhost` and `localhost` resolves to `::1` first here. Always use `http://localhost:3333`; `http://127.0.0.1:3333` is refused even when the server is healthy.
- Orphaned `node ... bin/server.ts` processes (PPID 1) survive interrupted `pnpm dev` or ad-hoc `node ace serve` runs and keep 3333 with stale code — the one hit on 2026-10-07 was serving 500s from a deleted `/tmp/ci-check` copy. Confirm a suspect's cwd with `lsof -a -p <pid> -d cwd` before killing it.

The Evaluation Worker is a queue-only Cloudflare Worker. Run `pnpm --filter @api-agent-inspector/worker dev` to start its local consumer; queue delivery logs appear in that Wrangler terminal.

### Hello-world sandbox smoke test (local)

Exercises the evaluation pipeline against a **real** Cloudflare Sandbox container without the control plane, queue, or database. It wires an in-memory run repository and the `HelloWorldHarness`/`HelloWorldGrader` fixtures to the real `CloudflareExecutionEnvironment`, so it is the quickest way to confirm the container path (create → materialize → run → grade → destroy) works.

```sh
pnpm --filter @api-agent-inspector/worker dev:hello-world   # wrangler dev on :8788, needs Docker
curl -sS -X POST http://localhost:8788/run
```

The response is a JSON report: `phases` (`provisioning` → `running` → `grading`), `outcome`, `graderStatus`, and grader `evidence` whose `observed.stdout` contains the materialized `TASK.md` text plus the harness output; `cleanupFailures` must be empty. First run builds the container image with Docker and can take a few minutes; later runs are fast. If Wrangler cannot find Docker on macOS, apply the `WRANGLER_DOCKER_BIN` note above. The dev worker is a separate, local-only entrypoint (`wrangler.hello-world.jsonc`, `src/dev/`) so the deployed Evaluation Worker stays queue-only.

- **Egress is unrestricted by default (product decision).** Evaluations created from the dashboard use `allowInternet: true` with an empty allowlist, so the agent can reach any host, as a developer would, and no interception runs. Restriction is opt-in: setting `allowInternet: false` with a non-empty `allowedHosts` switches on the deny-by-default allowlist. That restricted path is **not stable locally**: the real container intermittently hangs in the `running` phase under `wrangler dev --local` (observed roughly 2/3 to 4/6 attempts completing; the same code is consistent with an empty allowlist). The hello-world fixture uses allow-all so the smoke test stays deterministic, and restricted egress must be verified against a deployed worker. The enforcement wiring itself is unit-tested in `evaluation_sandbox_durable_object.test.ts` and `sandbox_egress_gateway.test.ts`.
- **Credentials are attached outside the sandbox.** A snapshot that declares an `outbound_header` injection intercepts the API host before the container starts, and `SandboxEgressGateway` sets the header on the way out. The secret lives in Durable Object storage and the gateway props and is never written into the container; revocation deletes it and re-registers the handler without it. `outbound_header` is the only injection kind. Environment-variable and file injection were removed, so no secret reaches the sandbox exec environment or filesystem.
- **Reusable agent-provider keys use encrypted Neon storage.** Set `AGENT_CREDENTIAL_ENCRYPTION_KEY` to the same base64-encoded 32-byte key in `apps/api/.env` and `apps/worker/.dev.vars`; generate a local key with `openssl rand -base64 32`. Never commit the value. Production must set it as a Railway `api` secret and a Cloudflare Evaluation Worker secret before profile-backed runs can decrypt keys. Each saved key is encrypted with AAD bound to its tenant and credential ref, and its envelope records `AGENT_CREDENTIAL_ENCRYPTION_KEY_ID` (default `v1`). A key from another tenant or row fails to decrypt. Rotating the key means setting a new key id, keeping the old key available under its id until saved keys are re-encrypted, then removing it.
- **A local Codex attempt is not wired yet.** The worker catalog maps `codex` to the real `CodexAgentHarness`, but the dev hello-world worker still runs the fixture harness so the smoke test stays deterministic. To try the real CLI locally, run `codex exec --sandbox danger-full-access --json --ephemeral --ignore-user-config --skip-git-repo-check -` in a container built from `apps/worker/Dockerfile`, with the task piped on stdin from `/workspace/TASK.md` and `CODEX_API_KEY` set to a placeholder: it starts, sends the placeholder as the bearer token, and fails at the API with 401 because the egress gateway that overwrites the header only exists in the deployed worker. `danger-full-access` is deliberate — Codex's inner sandbox needs user namespaces, which the container runtime denies, so `workspace-write` cannot start there.

### Dispatch flow local dev

- Keep `EVALUATION_RUNS_QUEUE` in `apps/dispatch-worker/wrangler.jsonc` bound to the existing `api-inspector-evaluations` Cloudflare Queue.
- The control plane sends one `POST /internal/dispatch` per created evaluation, the Dispatch Worker validates the service token and publishes one message per run, and the Evaluation Worker validates the payload against Neon before claiming work. The full contract lives in `AGENTS.md` under Architecture; what matters locally is the wiring: `DISPATCH_WORKER_URL=http://localhost:8787` and `DISPATCH_SERVICE_TOKEN` in `apps/api/.env`, with the same token in `apps/dispatch-worker/.dev.vars` (see `.dev.vars.example`; both gitignored). Without `wrangler dev` running, evaluation creation still commits but flashes a dispatch error.
- Gotcha: in `ace serve --hmr` dev, request-time `logger.info/error` output from the app process may not appear in the portless `app.log` (HMR supervisor stdio quirk); the same calls do appear in `node ace test` output — verify logging via tests, not the dev log.
- Retry dispatch from the Evaluation Worker goes through the `DISPATCH_WORKER` service binding (`https://dispatch.internal/internal/dispatch`), not over HTTP. **That call does not complete under `wrangler dev`**: the Dispatch Worker logs `handling POST https://dispatch.internal/internal/dispatch` and never returns, so `markRetryDispatchPublished` is never reached and the retry outbox intent stays leased until it expires and is re-claimed on the next cron tick. Calling the same endpoint directly on `:8787` returns `202` and publishes normally, and the published message is consumed normally — so the handler is fine and this is the local service-binding hop. Consequence: a lease-expiry-recovered attempt never receives a message locally, so the full retry loop is only verifiable against a deployed worker. Recovered attempts waiting on this are visible as an unpublished `evaluation.run.retry_queued` outbox row plus a `queued` attempt row.
- To exercise the Evaluation Worker's `scheduled()` recovery handler locally, use the Local Explorer endpoint with the cron in the **body**:

  ```sh
  curl -s -X POST "http://localhost:8787/cdn-cgi/local/explorer/api/local/scheduled?worker=api-agent-inspector-evaluation-worker" \
    -H 'content-type: application/json' -d '{"cron":"* * * * *"}'
  ```

  `GET /cdn-cgi/local/scheduled` returns "we lack a handler for ScheduledEvents". The `worker` parameter must name the Evaluation Worker, otherwise the request lands on the Dispatch Worker. The response is `{"result":{"outcome":"ok"}}`; an `"exception"` outcome means the handler threw (often a stale Hyperdrive connection after `node ace migration:run` — re-run the migrations and retry).

### Recovery cron — frequency and cost

`"triggers": { "crons": ["0 12 * * *"] }` in `apps/worker/wrangler.jsonc` fires **once per day at 12:00 UTC**. Cloudflare cron is UTC-only, so this is 13:00 London during BST and 12:00 London during GMT — it does not follow the UK DST switch (use `0 13 * * *` to anchor to 13:00 London in GMT instead). This is deliberate while the sandbox is a stub: an idle tick only runs two indexed Neon queries against an empty candidate set and the worker is not yet executing real runs, so recovery latency does not matter yet. The trade-off is that an expired attempt or a pending retry dispatch is only recovered within 24 hours. Cost is negligible (one invocation per day).

Revisit the interval once real execution lands: recovery latency is bounded by the cron interval, so a daily cron would strand expired attempts for up to 24 hours. Active attempts renew their 120s lease every 40s (`runLeaseDurationSeconds` and `leaseRenewalIntervalMs` in `apps/worker/src/run/execution_budget.ts`), so a lease only expires when the worker stops renewing it. Tune the cron against the actual lease-expiry rate (`*/2 * * * *` already detects expiry well inside a 120s window).

The Queue consumer runs with `max_batch_size: 1` (`apps/worker/wrangler.jsonc`) so one invocation runs one attempt. An attempt's wall-clock budget is its configured `execution.timeoutMs`, capped at 13 minutes to leave 2 minutes of the 15-minute invocation ceiling for persistence and teardown; larger values are rejected as `specification_timeout_exceeds_attempt_budget`.

### Local logs, traces, and metrics

While `wrangler dev` runs (wrangler >= 4.118; we pin `^4.141.0`):

- **Console logs** stream to the terminal running `wrangler dev` — run it in the background with output redirected to a file, then grep the file (Effect `Effect.log*` output lands there).
- **Local Explorer API** (agent-facing): `http://localhost:<port>/cdn-cgi/local/explorer/api` serves an OpenAPI schema, and `POST /cdn-cgi/local/explorer/api/local/observability/query` runs a **read-only SQL query** (`{"sql": "...", "params": [...]}`) over the local trace store — `spans` (trace_id, span_id, parent_id, name, kind, start_ms, duration_ms, outcome, error, JSONB `attributes` incl. HTTP status / cpu_time_ms) and `logs` (trace_id, ts_ms, level, message). Read JSONB attributes with `json(attributes)`; root invocation spans have `parent_id IS NULL`. Example:

  ```sh
  curl -s -X POST http://localhost:8787/cdn-cgi/local/explorer/api/local/observability/query \
    -H 'content-type: application/json' \
    -d '{"sql":"SELECT name, outcome, duration_ms, json(attributes) AS attrs FROM spans WHERE parent_id IS NULL ORDER BY start_ms DESC LIMIT 3"}'
  ```

- Press `e` in the `wrangler dev` terminal for the Local Explorer UI (human-facing traces/logs); `D` opens Chrome DevTools.
- Local tracing is automatic — the `observability.enabled` setting in `wrangler.jsonc` applies to the **deployed** worker only.

## Railway deploys (control plane)

Railway project **graceful-enjoyment** (`production`) has four GitHub-connected services: `api` (control plane, built from `apps/api/Dockerfile`), `@api-agent-inspector/worker`, `@api-agent-inspector/dispatch-worker`, and `@api-agent-inspector/local-postgres`.

- The `api` service deploys only when a push to `main` touches `apps/api/**` (`watchPatterns: ["/apps/api/**"]`; gitignore-style, a leading `/` anchors to the repo root).
- **Wait for CI is enabled** on `api` (`checkSuites: true`): a push to `main` creates the deployment in `WAITING`, and Railway deploys only after every GitHub Actions workflow on that commit succeeds (`.github/workflows/ci.yml`, which runs on push to `main`); a failing workflow skips the deploy and production keeps the previous version. There is no GitHub Actions deploy job — Railway's native GitHub integration is the deployer.
- The Railway MCP `update-service` tool does **not** expose `checkSuites`. Change it through the public GraphQL API with the authenticated CLI:

  ```sh
  # find the trigger id
  railway api 'query($p:String!,$e:String!,$s:String!){deploymentTriggers(projectId:$p,environmentId:$e,serviceId:$s,first:10){edges{node{id branch checkSuites validCheckSuites repository}}}}' --var p=<projectId> --var e=<environmentId> --var s=<serviceId>
  # enable Wait for CI
  railway api 'mutation($id:String!,$input:DeploymentTriggerUpdateInput!){deploymentTriggerUpdate(id:$id,input:$input){id checkSuites}}' --variables '{"id":"<triggerId>","input":{"checkSuites":true}}'
  ```

  `validCheckSuites > 0` means Railway sees a workflow on `push` to the branch, which Wait for CI requires.

## Cloudflare Workers production deploy

Two Workers run in production: `api-agent-inspector-dispatch-worker` (`apps/dispatch-worker`, queue producer) and `api-agent-inspector-evaluation-worker` (`apps/worker`, queue consumer with the Sandbox container). Deploying either one **requires explicit user approval**. This section does not cover the Railway `api` control plane, which the user owns.

- Both configs have no `env.production` block. `wrangler deploy` uses the top-level config and uploads the **current working tree**, so deploy from a clean checkout of the intended commit.
- Deploy the Dispatch Worker first, then the Evaluation Worker, so the queue producer and consumer move together. PRO-56 did not change dispatch-worker code, so that redeploy mainly keeps the pair on the same commit; the Evaluation Worker carries the code change.
- The Evaluation Worker deploy rebuilds the Sandbox container image (`containers` in `apps/worker/wrangler.jsonc`, `apps/worker/Dockerfile`). Wrangler builds it **locally with Docker**, so Docker must be running. On macOS, if Wrangler cannot find Docker, apply the `WRANGLER_DOCKER_BIN` note above.
- Before deploying the Evaluation Worker, check for in-flight runs. The container rollout can interrupt a running sandbox; the run then recovers through lease expiry in the `scheduled()` handler.

Preflight and validation (no mutation):

```sh
git status --short                                  # expect no output
git rev-parse --short HEAD                          # the commit being deployed
docker info --format '{{.ServerVersion}}'           # Docker daemon must be running
npx wrangler whoami                                 # account must be the production account
cd apps/dispatch-worker && npx wrangler deploy --dry-run
cd apps/worker && npx wrangler deploy --dry-run     # also builds the Sandbox image locally
```

- `--dry-run` on `apps/worker` builds the Sandbox container image through Docker (it prints the Docker build steps, then untags the image). It does not push the image or upload the Worker. A missing or unreachable Docker daemon fails the dry-run.

Production deploy (only after approval):

```sh
cd apps/dispatch-worker && npx wrangler deploy
cd apps/worker && npx wrangler deploy
```

Post-deploy verification (read-only):

```sh
cd apps/worker
npx wrangler deployments status --name api-agent-inspector-evaluation-worker
npx wrangler deployments status --name api-agent-inspector-dispatch-worker
npx wrangler secret list --name api-agent-inspector-evaluation-worker     # DISPATCH_SERVICE_TOKEN
npx wrangler secret list --name api-agent-inspector-dispatch-worker       # DISPATCH_SERVICE_TOKEN
npx wrangler queues list                                                  # api-inspector-evaluations: 1 producer, 1 consumer
npx wrangler hyperdrive list                                              # 0672dec82bd5415993b2e99f94312e75 -> Neon neondb
npx wrangler r2 bucket list                                               # api-agent-inspector-evidence
npx wrangler tail api-agent-inspector-evaluation-worker                   # streams logs; Ctrl-C to stop
```

- `deployments status` should show the new version at 100%. The current production versions are the 2026-10-14 uploads (Evaluation `8c7acdc5-…`, Dispatch `9abba6c2-…`) and predate the PRO-56 catalog.
- The `DISPATCH_SERVICE_TOKEN` secret is set on both Workers. Rotating it means updating both sides in the same change.
- `wrangler tail` streams logs from the deployed Worker only, so run it during the evaluation flow, not after it.

### Cloudflare account inspection with `pnpm cf-api`

The `wrangler` CLI does not surface every read (cron schedules, queue consumers, per-version config). `scripts/cf-api.mjs` wraps the Cloudflare REST API and reuses the token Wrangler already holds, so you stop re-deriving it:

```sh
pnpm cf-api whoami                                                    # account id + token source
pnpm cf-api GET workers/scripts/api-agent-inspector-evaluation-worker/schedules
pnpm cf-api GET /accounts/{account}/queues/api-inspector-evaluations
pnpm cf-api PUT /accounts/{account}/workers/scripts/<worker>/schedules --data '[{"cron":"0 0 * * *"}]'
```

`{account}` and relative paths resolve to `/accounts/<id>/…`; `--data` takes JSON for POST/PUT/PATCH. The token comes from `wrangler auth token` (which refreshes an expired OAuth token) or `CLOUDFLARE_API_TOKEN`, and is never printed. A `PUT` here mutates production — treat it like a deploy and get approval first.

### Triaging a production evaluation run (read-only)

The **written result is the first place to look**, not a live tail — Neon is the system of record and the worker persists the failure `reason` (since PRO‑57 it carries the underlying cause, e.g. `execution_failed: <detail>`). Query production Neon with the run/attempt/result chain:

```sql
SELECT e.public_id,
       r.task_key,
       r.status        AS run_status,
       a.attempt,
       a.status        AS attempt_status,
       a.failure_category,
       res.outcome,
       res.result->>'reason'            AS reason,
       res.result->>'graderExplanation' AS grader_explanation
FROM evaluations e
JOIN evaluation_runs r ON r.evaluation_id = e.id
LEFT JOIN evaluation_run_attempts a ON a.evaluation_run_id = r.id
LEFT JOIN evaluation_run_results res ON res.evaluation_run_attempt_id = a.id
WHERE e.public_id = 'eval_…'
ORDER BY r.id, a.attempt;
```

Run it against production with `node .opencode/skill/self-verification/scripts/verify.mjs db --prod "<sql>"`. `--prod` reads `PROD_DATABASE_URL` and always runs read-only at the connection: `--allow-write` is refused, multi-statement SQL is refused, and a `WITH … DELETE` fails inside a `READ ONLY` transaction. Point `PROD_DATABASE_URL` at a read-only role or a Neon read replica so the guarantee also holds outside the tool. The Neon MCP `run_sql` tool is write-mode on this project; do not use it for production reads.

- To **create** a production evaluation (which produces the `eval_…` id) you need the production control plane UI — there is no scripted trigger, so this is a user action. Once you have the id, the query above answers "what happened" without waiting on logs.
- If you still need live logs, `npx wrangler tail --format json api-agent-inspector-evaluation-worker > /tmp/tail.log` (run it **during** the flow, then stop it) captures structured events that the written result may not include.
