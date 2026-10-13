# AGENTS.md

Guidance for coding agents working in this repository.

## What this project is

**API Agent Inspector** measures whether autonomous coding agents (Codex, Claude Code, etc.) can discover, integrate, test, and use an API to build a real working solution. It is an **API developer-experience and agent-readiness testing platform**, not a generic coding-agent benchmark.

Read these first before making product or architecture decisions:

- `docs/api-agent-readiness-product-brief.md` — why the product exists, primitives, MVP scope.
- `docs/api-agent-readiness-technical-design-updated.md` — stack, architecture, abstractions, lifecycle.
- `README.md` — monorepo layout and commands.

## Status

This repository is an **initialized skeleton**. The product is not implemented yet. Packages export empty stubs; build out from the documented interfaces.

## Knowledge capture (required)

This repo is the source of truth for future agents. Whenever you learn something durable and non-obvious — a command, a gotcha, a resolved ambiguity, a new interface, a decision that was made, a corrected assumption — you must record it:

1. Update `AGENTS.md` for agent-facing conventions, commands, and workflow rules.
2. Update the relevant `docs/*.md` file for product or architecture knowledge.
3. **Stop and show the user the exact proposed edit, and ask for confirmation before writing it.** Do not silently modify `AGENTS.md` or `docs/`.
4. If the user declines, do not write it; if they approve, apply it and mention where it was recorded.

Keep entries concise, factual, and free of one-off session details that will not help a future agent.

## Linear task tracking (required)

Before starting work on any task, ask the user whether to track it in a Linear issue (in the API Agent Inspector project:
https://linear.app/projectsmarlon/project/api-agent-inspector-bb83aa354eb0). Only search for or create an issue if the user
confirms or explicitly asks for it — do not proactively search Linear for matching issues, as it consumes too much context.

If the current branch name or recent commit messages contain a Linear identifier, inspect that issue and update it instead of
creating a new one.

The issue must include:

- A concise task title.
- A description of the requested work, relevant context, and acceptance criteria.
- Links or references to affected files when known.

Before considering the work complete, update the Linear issue with:

- What was implemented.
- Tests or verification performed.
- Any remaining risks, limitations, or follow-up work.

Do not close the issue when implementation is complete. Leave it open until the user explicitly says the task is done, then close it. When user ask you to commit the change introduce the Linear issue ticket number into the commit message (e.g PRO-5: Add evaluation)

Use existing issues in this project as task history. Query them only when you have a question about previous work or decisions.

## Monorepo layout

```
apps/
  api/        AdonisJS control plane + React/Inertia dashboard
  worker/     Node.js evaluation worker (orchestrator)
  dispatch-worker/  Cloudflare Dispatch Worker (queue producer); wrangler + Effect (ManagedRuntime)
packages/
  shared/     Shared types and contracts
  execution/  ExecutionEnvironment abstraction (Local Docker / Cloudflare Sandbox)
  agents/     AgentHarness abstraction (Codex / Claude Code)
  graders/    Grader abstraction (static / API / state / browser)
```

## Commands

Run from the repo root (`pnpm dev` starts the full local stack; build, lint, typecheck, and test fan out through Turborepo):

```sh
pnpm install
pnpm dev         # full local stack
pnpm build       # build all packages and apps
pnpm lint        # lint everything
pnpm typecheck   # typecheck everything
pnpm test        # run all test suites
pnpm format      # prettier across **/*.{ts,tsx,md,json}
```

Target a single workspace:

```sh
pnpm --filter api dev
pnpm --filter @api-agent-inspector/worker test
```

Testing: **Vitest** for `worker`, `dispatch-worker`, and the `packages/*`; **Japa** (`node ace test`) for `apps/api`.

Always run `pnpm lint` and `pnpm typecheck` after changes. Run the relevant `test` suite when touching behavior.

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

## Cloudflare Worker local development (`apps/dispatch-worker`)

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
- `pnpm dev` preflights the API port before touching Docker: if `LOCAL_API_PORT` (default 3333) is busy it exits with the holding pid(s) rather than starting. AdonisJS's `serve` resolves its port through `get-port`, which probes every local interface address and silently falls back to a random port on `EADDRINUSE` — so "the app is not on 3333" is nearly always a stale listener, not a config problem. Inspect with `lsof -nP -iTCP:3333 -sTCP:LISTEN`. Probing only `localhost`/`0.0.0.0` is not enough on macOS: Node sets `SO_REUSEADDR`, so a listener bound to `127.0.0.1` does not block a wildcard bind. Probe each interface address, which is what `dev.mjs` does.
- The API binds `[::1]` (IPv6 loopback) because `HOST=localhost` and `localhost` resolves to `::1` first here. Always use `http://localhost:3333`; `http://127.0.0.1:3333` is refused even when the server is healthy.
- Orphaned `node ... bin/server.ts` processes (PPID 1) survive interrupted `pnpm dev` or ad-hoc `node ace serve` runs and keep 3333 with stale code — the one hit on 2026-10-07 was serving 500s from a deleted `/tmp/ci-check` copy. Confirm a suspect's cwd with `lsof -a -p <pid> -d cwd` before killing it.

The Evaluation Worker is a queue-only Cloudflare Worker. Run `pnpm --filter @api-agent-inspector/worker dev` to start its local consumer; queue delivery logs appear in that Wrangler terminal.

### Dispatch flow local dev

- Keep `EVALUATION_RUNS_QUEUE` in `apps/dispatch-worker/wrangler.jsonc` bound to the existing `api-inspector-evaluations` Cloudflare Queue.

- The control plane (`apps/api`) sends one `POST /internal/dispatch` per created evaluation (`{evaluationId, tenantId, runs: [{runId, runInternalId, attempt}]}`, Bearer service token) to the Dispatch Worker, which validates the token and publishes one message per run to the `api-inspector-evaluations` Cloudflare Queue before accepting it. Queue messages retain the compact public evaluation/run IDs and add `runInternalId` (database primary key) and `tenantId` (UUID) for direct tenant-scoped lookup; the Evaluation Worker must validate these values and the run/evaluation relationship against Neon before claiming work. Local dev needs `DISPATCH_WORKER_URL=http://localhost:8787` + `DISPATCH_SERVICE_TOKEN` in `apps/api/.env` and the same token in `apps/dispatch-worker/.dev.vars` (see `.dev.vars.example`; both gitignored). Without `wrangler dev` running, evaluation creation still commits but flashes a dispatch error. `POST /api/v1/evaluations` returns `202` after dispatch acceptance, `502` when the worker is unreachable.
- Gotcha: in `ace serve --hmr` dev, request-time `logger.info/error` output from the app process may not appear in the portless `app.log` (HMR supervisor stdio quirk); the same calls do appear in `node ace test` output — verify logging via tests, not the dev log.
- Retry dispatch from the Evaluation Worker goes through the `DISPATCH_WORKER` service binding (`https://dispatch.internal/internal/dispatch`), not over HTTP. **That call does not complete under `wrangler dev`**: the Dispatch Worker logs `handling POST https://dispatch.internal/internal/dispatch` and never returns, so `markRetryDispatchPublished` is never reached and the retry outbox intent stays leased until it expires and is re-claimed on the next cron tick. Calling the same endpoint directly on `:8787` returns `202` and publishes normally, and the published message is consumed normally — so the handler is fine and this is the local service-binding hop. Consequence: a lease-expiry-recovered attempt never receives a message locally, so the full retry loop is only verifiable against a deployed worker. Recovered attempts that are waiting on this are visible as an unpublished `evaluation.run.retry_queued` outbox row plus a `queued` attempt row.
- To exercise the Evaluation Worker's `scheduled()` recovery handler locally, do **not** use `GET /cdn-cgi/local/scheduled` (it returns "we lack a handler for ScheduledEvents"). POST to the Local Explorer endpoint with the cron in the **body**:
  ```sh
  curl -s -X POST "http://localhost:8787/cdn-cgi/local/explorer/api/local/scheduled?worker=api-agent-inspector-evaluation-worker" \
    -H 'content-type: application/json' -d '{"cron":"* * * * *"}'
  ```
  The worker name must be the Evaluation Worker, otherwise the request lands on the Dispatch Worker. The response is `{"result":{"outcome":"ok"}}`; an `"exception"` outcome means the handler threw (often a stale Hyperdrive connection after `node ace migration:run` — re-run the migrations and retry).

### Recovery cron — frequency and cost

`"triggers": { "crons": ["* * * * *"] }` in `apps/worker/wrangler.jsonc` fires **once per minute**, not once per second: Cloudflare cron has no seconds field, and `* * * * *` is the finest granularity available (1,440 invocations/day, 43,200/month). Cost is not a concern on Workers Standard — that is 0.43% of the 10M included monthly requests, and an idle tick only runs two indexed Neon queries against an empty candidate set. Two caveats: the Workers **Free** plan caps CPU at 10ms per invocation, which an idle tick (~25-100ms wall locally) can exceed, and the retry publish is a worker-to-worker service-binding call, which is billed at the standard request rate.

Keep it per-minute while the sandbox is a stub, but **revisit the lease/cron relationship once real execution lands**: `runLeaseDurationSeconds = 120` (`apps/worker/src/evaluation_run_consumer.ts`) plus minute-polling means recovery latency is bounded by the cron interval, and long real runs (provisioning, agent execution) will churn under a 120s lease. Tune the interval against observed run durations and actual lease-expiry rate — `*/2 * * * *` would already detect expiry well inside a 120s window. That is also the point to weigh Cloudflare Workflows, given the 15-minute ceiling on a single Queue consumer invocation.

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

## UI validation (required visual feedback loop)

Never ship UI work based on lint/typecheck alone — visually verify the rendered result.

1. Start the dev server (port 3333 is reserved for the user's `pnpm dev` server —
   never bind to it, and never kill a process listening on it without confirming
   with the user first; orphaned `bin/server.ts` processes are the usual false
   positive):

   ```sh
   pnpm --filter api dev:portless   # -> https://api.localhost:1355/dashboard/overview
   ```

   `dev:portless` runs the app through [portless](https://portless.sh), which
   assigns a random port via `PORT` and proxies `https://api.localhost` to it —
   no conflict with the user's server. Run `portless list` to get the active URL
   (port suffix is `:1355` until the proxy runs with sudo on 443). In git
   worktrees, the branch name is prepended (e.g. `fix-ui.api.localhost`). When
   validating through portless, the Vite HMR websocket console error is expected
   and ignorable (HMR does not route through the proxy).

2. Screenshot the rendered page with Playwright + the system Chrome binary (no Playwright browser download needed):

   ```sh
   node node_modules/.pnpm/playwright@1.63.0/node_modules/screenshot.mjs <url> <output-prefix>
   # e.g.
   node node_modules/.pnpm/playwright@1.63.0/node_modules/screenshot.mjs https://api.localhost:1355/dashboard/overview /tmp/ui-check
   ```

   Writes `<output-prefix>-viewport.png` and `<output-prefix>-full.png` (full page), and prints any browser console/page errors (treat unexplained errors as failures; a favicon 404 is known and ignorable). The script lives in `apps/api/tmp/` (gitignored) and launches `/Applications/Google Chrome.app`.

3. Read the screenshot(s) with the image-reading tool and inspect them: layout, spacing, alignment, font loading, badges/status colors, and design-system compliance (tokens-only, hairline borders, no heavy shadows, correct radii).
4. Fix any issues and re-screenshot until the UI is correct.
5. When a flow involves Inertia flash messages or authenticated state, verify through
   the page's actual JSON payload, not just screenshots: the initial page data lives in
   `<script data-page="app" type="application/json">` (the attribute itself is the
   mount-id `"app"`, not the JSON — don't try to parse it). Note the dev asset version
   is always `1` (`X-Inertia-Version`), and `session.flash()` keys other than
   `success`/`error` must be explicitly exposed in `InertiaMiddleware.flash()`
   (`apps/api/app/middleware/inertia_middleware.ts`) to reach the client.

Watch out: `apps/api/inertia/css/app.css` contains global element selectors (`button`, `header`, `main`, `input`) that leak into any new screen — prefer `div` wrappers with classes or class-scoped overrides, and always confirm via screenshot that element styles did not leak.

## Self-verification (feature map + CLI)

Verify UI/flow work with evidence, not lint/typecheck alone. Load the `self-verification`
skill (`.opencode/skill/self-verification/SKILL.md`).

- `feature-map.json` is the canonical site map (routes, features, user entry points,
  gotchas, selectors, shortcuts, runnable flows). After changing routes/UI run
  `node .opencode/skill/self-verification/scripts/feature-map.mjs check` (drift), then
  `sync`/`render`; `render` also writes the generated per-feature recipe pages under
  `features/`. Never hand-edit `FEATURE-MAP.md` or `features/*.md`.
- Before driving anything run
  `node .opencode/skill/self-verification/scripts/verify.mjs doctor` — one read-only check
  that the app is reachable, Playwright loads, the DB is up, the saved session is valid, and
  the map is in sync.
- `verify.mjs app start`/`app stop` manage a detached dev server (reads `app.devCommand`);
  `app stop` reaps the whole process tree — use it instead of killing by process name.
- Drive flows and capture evidence:
  `node .opencode/skill/self-verification/scripts/verify.mjs feature <id> [--flow <flowId>]`.
  Mutating flows require `--allow-mutating`. Bundles land in `apps/api/tmp/self-verify/<run>/`
  (gitignored) and should be attached to the Linear issue as verification.
- `auth` saves a Playwright storage state; flows with tenant-data preconditions need a fresh
  `auth` run. Inertia `flash` is top-level in the page payload (`flash.*`), not `props.flash.*`.
- Backend work needs database evidence too, not just UI assertions. `verify.mjs db "SELECT ..."`
  runs read-only SQL (`--json`, `--file`; `--allow-write` only to fabricate state for a branch).
  The `expectDb` step verb asserts query results inside a flow, so one flow can prove the UI
  action _and_ the persisted rows — see `evaluations.new.start`, which asserts the run/attempt/
  result rows after submitting the form. Cast `bigint` columns (`fencing_token::int`) when
  comparing numbers; `pg` returns them as strings.

## Controller vs service boundary (lint-enforced)

- Controllers (`apps/api/app/controllers`) are HTTP adapters only: validate input, call services, translate results into Inertia/JSON responses (status codes, redirects, flash, view models, formatting). No `db.transaction()` or multi-model writes in controllers.
- Services (`apps/api/app/services`) own use cases: transactions, multi-model writes, status transitions, external coordination (e.g. dispatch). They must not import from `#controllers/*`, `#middleware/*`, or `@adonisjs/core/http` — no `HttpContext`/request/response/session/inertia in services. They take and return plain data/models.
- Decision test: if the logic had to run from a console command or the worker instead of HTTP, would it still make sense? If yes, it belongs in a service.
- Examples by decision test (not lint-enforced): query fan-out/aggregation for a view (e.g. `ListRecentEvaluationsService`) and shared create-then-dispatch flows (e.g. `SubmitEvaluationService`, which returns `dispatchError` instead of throwing so each surface translates the outcome) are service code; response-body serialization that only serves one HTTP surface may use a service (`EvaluationResponseService`) but never the reverse — no HTTP types in services.
- Enforced by ESLint: `eslint-plugin-boundaries` (`boundaries/dependencies`) plus custom rules in `apps/api/eslint-rules/boundary.mjs` (`boundary/no-http-in-services`, `boundary/no-db-transaction-in-controllers`, `boundary/no-http-client-in-services`), configured in `apps/api/eslint.config.js`. `pnpm --filter api lint` fails on violations — never bypass these rules to make lint pass; move the code to the right layer instead.
- **Outgoing HTTP from services:** never import an HTTP client (`axios`, `node-fetch`, `got`, `undici`, `ky`, `cross-fetch`) or call the global `fetch()` inside `app/services`. The pattern is port + adapter + binding:
  1. Define a port in `app/clients/` (e.g. `OutboundHttpClient` — abstract class so it doubles as the container binding key) with request/response types shaped by what callers need, not by what the client library offers.
  2. Implement the adapter in `app/clients/` (e.g. `AxiosOutboundHttpClient`); adapters are the only files allowed to import HTTP client packages.
  3. Bind port → adapter in `providers/` as a singleton (e.g. `outbound_http_client_provider.ts`, registered in `adonisrc.ts`); resolve with `await app.container.make(OutboundHttpClient)` and allow constructor injection for tests (`container.swap(Port, () => new FakePort())` — note `container.swap` only accepts class keys, which is why the port is an abstract class and not a string-keyed binding).
- Extend the existing ports instead of adding parallel ones; if a new outbound need doesn't fit `OutboundHttpClient`, add a focused port in `app/clients/` following the same three steps.

## Testing strategy

Two runners, matched to each tool's strength. Do not migrate one to the other:

- **Japa (`node ace test`) for `apps/api`** — Adonis-specific plugins (`testUtils.db().migrate()`, `apiClient` with CSRF/session/auth cookies, db assertions) make it the only sane choice for controllers, middleware, and models. Never replace this with Vitest.
- **Vitest (`vitest run`) for `apps/worker` and `packages/*`** — these are framework-agnostic TS libraries; Vitest gives watch mode, mocking (`vi.mock`), snapshots, and coverage.

### Layered approach

| Layer                  | Tool                       | Scope                                                                                    |
| ---------------------- | -------------------------- | ---------------------------------------------------------------------------------------- |
| Unit                   | Vitest                     | `packages/shared` helpers/contracts, grader scoring logic, pure functions                |
| Unit (backend)         | Japa `unit` suite          | Models + hooks (e.g. `public_id` generation), services, transformers                     |
| Functional (API tests) | Japa `apiClient`           | Controllers + middleware + DB via real HTTP requests (`tests/functional`)                |
| Integration            | Vitest                     | Worker orchestrator against fake `ExecutionEnvironment`/`AgentHarness`/`Grader` adapters |
| Browser (E2E)          | Japa browser client        | Critical Inertia flows only (signup → login → create API)                                |
| Visual                 | Playwright screenshot loop | UI work per the "UI validation" section above (not part of `pnpm test`)                  |

### Conventions

- Test depth is proportional to risk: graders (`packages/graders`) and worker retry/idempotency/lease logic get the deepest coverage; controllers get breadth via functional tests; UI gets spot-check browser tests only.
- Graders and harness adapters are tested against recorded fixtures (`tests/fixtures/` per package), never real agent/API runs in CI.
- Execution-plane tests hit real Docker only behind `describe.skipIf(!process.env.DOCKER)`.
- State reset in Japa: standardize on `testUtils.db().truncate()` (or per-test migration where schema churn demands it); pick one pattern per suite.
- SQLite via `.env.test` is fine for API functional tests, but worker lease/claim semantics and any Postgres-specific SQL must be tested against real Postgres.
- Each Vitest workspace should have an explicit `vitest.config.ts` (don't rely on defaults).

## Conventions

- **Public and internal IDs (enforced for all new tables/resources):** every customer-visible entity must have a `public_id` column alongside its auto-increment `id` — `table.string('public_id', 30).notNullable().unique()` — in the format `<resource prefix>_<15-char nanoid>` (e.g. `api_ZsIylPM6qgM`). The compact `public_id` is the stable customer-facing resource reference used in URLs and API responses, and may also be used for correlation. Generate it in a `beforeCreate` hook on the Lucid model using `api.publicId ??= \`api_${nanoid(15)}\``(the`??=`allows explicit IDs in seeders/factories). The auto-increment`id`is the internal database key: do not expose it in customer-facing URLs/API responses, logs, artifacts, or agent/sandbox inputs. It may be carried as`runInternalId`only in the authenticated backend dispatch/queue contract for direct run lookup; pair it with`tenantId`and validate both, along with the public IDs and parent relationship, against Neon before use. When the worker also needs to generate or validate public IDs, add the shared helper/prefix list to`packages/shared` instead of duplicating it.
- **Shared contracts (`packages/shared/src`):** `src/index.ts` is a re-export barrel only. Put new types and helpers in the domain module:
  - `common/`: shared id lists (`ids.ts`), `JsonValue`, internal `guards.ts` (not exported)
  - `pins/`: `ImmutableVersionPin`
  - `target/`: evaluation target configuration
  - `task/`: task definition
  - `credentials/`: credential provisioning (metadata only, never raw secret fields)
  - `evidence/`: observed evidence
  - `artifacts/`: artifact references
  - `evaluation/`: persisted resolved configuration snapshot (identity/routing + `shared` pins + per-task entries + non-secret credential provisioning metadata)
  - `status/`: status enums, attempt results, status periods
  - `api/`: create-evaluation request/response and run summaries
  - `dispatch/`: dispatch and queue message contracts
  - `redaction.ts`: secret redaction helpers

  To add a contract:
  1. Add the type and its `validate*`, `is*`, `normalize*`, and `serialize*` functions to the domain module, following the existing pattern.
  2. Add a new module to the barrel only when you create a new file.
  3. Put tests in `<domain>/<module>.test.ts` and reuse `src/fixtures/valid_contracts.ts`.
  4. Import sibling domains by file path, not through the barrel, and keep the dependency graph acyclic (`common` <- `pins` <- `target` <- `task`; `artifacts` <- `evidence`).
  5. Run the shared package's test, typecheck, and lint, then the root commands.
- **TypeScript end-to-end**, ESM only (`"type": "module"`). Use `.js` extensions in relative imports (NodeNext resolution).
- Follow `tsconfig.base.json`: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`. Do not weaken these.
- Package names use the `@api-agent-inspector/*` scope; internal deps use `workspace:*`.
- AdonisJS code uses `#` import aliases (`#controllers/*`, `#models/*`, `#services/*`, etc. — see `apps/api/package.json`) and [IoC container bindings](https://docs.adonisjs.com/guides/concepts/dependency-injection). Follow the existing file structure (`app/controllers`, `app/models`, `app/middleware`, `config/`, `start/`, `database/migrations`).
- Lint: `@adonisjs/eslint-config` (+ `react`) in `apps/api`; `@eslint/js` + `typescript-eslint` in the worker and packages. Prettier with `@adonisjs/prettier-config` in `apps/api`, root Prettier elsewhere.
- **Do not add code comments** unless explicitly requested.
- Never commit `build/`, `dist/`, `.turbo/`, `.adonisjs/`, or `.env` files.
- **UI design system:** All UI work must follow the repo design system — read `DESIGN.md` and use the CSS tokens in `apps/api/inertia/css/app.css` (the single source of truth; skill docs in `.opencode/skill/design-system/`). Screen specs live in `docs/api-agent-readiness-ui-spec.md`. The `design-system` skill (`.opencode/skill/design-system/SKILL.md`) must be loaded when creating or modifying any UI.
- **Multitenancy (shared schema):** every customer table carries `tenant_id` (UUID FK → `tenants.id`, indexed). Tenants use a UUID primary key (no `public_id`; user-approved exception to the nanoid convention). Tenant-scoped models (Api, Evaluation, EvaluationRun, EvaluationStatusHistory, EvaluationRunStatusHistory, EvaluationOutbox) compose `withTenantScope()`, which overrides static `query()` to append `.where('tenant_id', ...)` and stamps `tenant_id` via a `beforeCreate` hook. `users` is NOT read-scoped; `users.tenant_id` is set explicitly during signup.
- **Tenant context** is ALS-backed (`app/services/tenant_context.ts`), seeded by `tenant_middleware` from `auth.user.tenantId`. Fail-closed: scoped queries/creates without a context throw. Tenant-scoped creates must always require an active tenant context; if a caller supplies `tenantId`, reject it when it differs from the active context. Non-HTTP code (worker, console, tests) must wrap work in `TenantContext.run(tenantId, fn)`.
- **Lucid 22 has no global scopes** and `@beforeFetch/@beforeFind` hooks do NOT cover `query()` chains; all finders route through static `query()`, which is why the mixin overrides it. Gotchas: decorators are NOT allowed inside class expressions (register mixin hooks imperatively via `TenantScoped.boot()` + `TenantScoped.before(...)`); string/UUID PK models need `static selfAssignPrimaryKey = true` or Lucid overwrites the id with sqlite's rowid.
- **`database/schema.ts` is AUTO-GENERATED** by `node ace schema:generate` (runs automatically after `node ace migration:run`) — never hand-edit it. `schema:generate` emits it unformatted, so a bare `node ace migration:run` leaves `pnpm --filter api lint` failing on `prettier/prettier`. `dev.mjs` formats it after migrating (root `pnpm dev` is safe); when you migrate by hand, run `pnpm exec prettier --write apps/api/database/schema.ts` before linting or committing.
- **SQLite migrations:** knex-sqlite implements `dropColumn` as full table recreation, which breaks on tables referenced by FKs, and NOT NULL columns can't be added to non-empty tables. Prefer folding schema changes into the original `createTable` migrations while pre-production; don't ship `alterTable` add-column migrations that must round-trip on sqlite.

## Architecture rules

Keep the architectural boundary intact:

```
AdonisJS on Railway = Control Plane
Dispatch Worker in Cloudflare Workers = Queue ingress (producer)
Evaluation Worker in Cloudflare Workers = Orchestrator (queue consumer)
Neon PostgreSQL = Durable system of record; D1 is not used
Cloudflare Queues = Run dispatch
Cloudflare Sandbox + R2 = Isolated execution + artifacts
```

- The worker's orchestration core must depend on interfaces; isolate Cloudflare Queue, Hyperdrive, and Sandbox bindings in the Worker entrypoint/adapters. Cloudflare Sandbox SDK access belongs behind the `ExecutionEnvironment` adapter (`packages/execution`).
- The Cloudflare Evaluation Worker coordinates runs but does not execute local child processes. Agent CLIs and other commands run inside Cloudflare Sandbox through `ExecutionEnvironment`.
- Cloudflare Workers provide a partial Node.js compatibility layer, not a general Node.js process runtime. Queue consumer invocations are limited to 15 minutes; decide whether longer runs need Cloudflare Workflows before relying on one invocation for a full evaluation.
- Durable state lives in **Neon PostgreSQL**; the sandbox is ephemeral execution state. Copy logs/artifacts to R2 before teardown.
- **AdonisJS owns control-plane state** and Neon PostgreSQL is the system of record. Queue messages carry public evaluation/run IDs plus `runInternalId` and `tenantId` for lookup, not full configuration or credentials; the worker validates them and reloads persisted state from Neon.
- Cloudflare Queues accepts messages from Workers via Queue bindings and from HTTP clients via the Queues REST API. The Dispatch Worker stays the ingress so the control plane never holds a Queues API token. The control plane commits evaluation/run records to Neon, then sends one dispatch request per evaluation (`POST /internal/dispatch` carrying `{evaluationId, tenantId, runs: [{runId, runInternalId, attempt}]}`) to the **Dispatch Worker**, a dedicated producer Worker that validates the service token and publishes one Queue message per run via `sendBatch()` (100 messages per call); each Queue message carries `evaluationId`, `tenantId`, `runId`, `runInternalId`, and `attempt`. AdonisJS waits for its acceptance confirmation before returning `202`. The Evaluation Worker is a separate deployable, queue-only, with no public HTTP surface. Store the shared dispatch service token as a backend secret in both the Railway api service and the Dispatch Worker. Do not add CDC, `LISTEN`/`NOTIFY`, an outbox relay, or database polling without a new architecture decision.
- Database commit and Queue publication are not atomic. Use idempotent evaluation submission retries and worker leases/duplicate protection; a run committed but not published requires client retry or manual redispatch.
- Use Neon’s pooled PostgreSQL endpoint for AdonisJS runtime traffic on Railway (`DB_HOST`) and a direct endpoint for migrations or administration requiring session-level behavior. Give the Evaluation Worker a Hyperdrive binding for Neon access. Keep Neon credentials in backend secrets and never expose them to coding-agent sandboxes.
- Extend the documented abstractions instead of inventing parallel ones:
  - `ExecutionEnvironment` (`packages/execution`) — create/writeFile/readFile/exec/collectArtifacts/destroy.
  - `AgentHarness` (`packages/agents`) — `run(AgentRunInput): Promise<AgentRunResult>`.
  - `Grader` (`packages/graders`) — `run(GraderInput): Promise<GraderResult>`.
- Add new types/contracts to `packages/shared` and consume them from `worker` and `packages/*`.
- Worker-side contract ownership: `apps/worker/src/evaluation_run_repository.ts` owns the persistence port; the PostgreSQL/Hyperdrive implementation belongs under `apps/worker/src/adapters/neon/`. Cloudflare binding types and composition, the Sandbox Durable Object, and R2 adapters live under `apps/worker/src/adapters/cloudflare/`. `ExecutionEnvironment` belongs in `packages/execution`, `AgentHarness` in `packages/agents` (which depends on execution), and `Grader`/`GraderResult` in `packages/graders`. Shared persisted configuration and artifact references belong in `packages/shared`. Artifact references include a `storage` implementation identifier (such as `r2`) so consumers can distinguish the backing store, plus a generic `key`, content type, and size; provider-specific addressing and storage operations remain inside the adapter. Domain packages must not expose Cloudflare types.

## Evaluation principles

These are non-negotiable design constraints from the product brief:

- **Measure real outcomes, not generated code looking plausible.** Graders verify observable behavior (API responses, provider/DB state, UI results), not code shape.
- **Prefer deterministic graders.** LLM judging may summarize evidence later but must never be the pass/fail source of truth.
- **Evidence is first-class.** Every result carries pass/fail/partial status, expected vs observed behavior, structured values, duration, failure category, and evidence references. Never store a bare score.
- **Classify failures and distinguish** API/DX weakness from agent weakness, environment weakness, infrastructure failure, and grader failure.
- **Fairness:** keep API version, docs version, SDK version, repository, task instructions, credentials, runtime, network policy, graders, timeout, and resource limits constant across agents.
- **Idempotent, retry-safe worker:** unique run IDs, attempt numbers, lease/claim, explicit state transitions, duplicate-result protection, cleanup in `finally`. Retry infrastructure failures, not ordinary task failures.

## Security (must-follow)

- Never expose customer secrets to the frontend, task instructions, or repositories.
- Use evaluation-scoped credentials; prefer short-lived credentials or a credential proxy.
- Redact secrets from logs and artifacts.
- Restrict outbound network access and command execution; validate file paths.
- Authenticate internal execution routes (`/internal/...`) with service-to-service auth; add request IDs, audit logs, rate limits, and command timeouts.
- Apply retention policies to evidence and artifacts.

## Scope discipline

Do not build ahead of MVP scope. Explicitly out of scope initially: large agent leaderboards, a generic benchmark marketplace, automatic documentation rewriting, LLM judging as the foundation, hundreds of tasks per API, adding many harnesses, complex live-streaming UI, full CI/CD integration, and public badges. Start with ~5 tasks and 2 harnesses.

## Open questions

Design decisions still open are listed in the technical design ("Open technical questions") and product brief ("Key open questions"). When a task depends on one, prefer the simplest option consistent with the phases in the technical design, and surface the decision rather than silently inventing a contract.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:

- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
