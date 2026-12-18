# AGENTS.md

## Per-task loop

Run these four steps in order for every task.

1. **Scope** — before writing code, ask the user whether to track the task in a Linear issue (project link in _Pointers_). Search for or create an issue only on an explicit yes. When the branch name or recent commits carry a `PRO-n` identifier, that issue is the task: read it and update it in place rather than opening a new one.
2. **Orient** — if the task touches product shape or architecture, read the product brief and technical design first (links in _Pointers_). For any codebase question, answer it with `graphify query "<question>"` before grepping.
3. **Build** — implement against Conventions and Architecture below. `pnpm lint` and `pnpm typecheck` pass, and the touched suite is green. For UI or flow work, the bar is evidence, not a passing check: drive it and capture the bundle (see _Verification_).
4. **Record** — the Linear issue carries what was implemented, what was verified, and what remains risky or unfinished. Leave the issue open until the user says the task is finished, then close it. Draft commits as `PRO-<n>: <summary>`.

**Done** when all four hold: the user answered the Linear question, the relevant docs were read, lint + typecheck pass with the touched suite green, and the issue carries the verification record. Keep recorded entries concise, factual, and free of one-off session detail — this repo is the source of truth for the next agent.

**A deviation is a question for the user.** If the build differs from the ticket, the design doc, or the UI spec, stop and ask before going on. Do not record a deviation as accepted in a design doc, a status table, or the issue yourself. Record the user's answer after it arrives.

## What this project is

**API Agent Inspector** measures whether autonomous coding agents (Codex, Claude Code, etc.) can discover, integrate, test, and use an API to build a real working solution. It is an **API developer-experience and agent-readiness testing platform**, not a generic coding-agent benchmark.

**Status: implemented and running.** Accounts, APIs, evaluations, dispatch, the dispatch and evaluation Workers, sandbox lifecycle, and run orchestration have all landed, along with real `ExecutionEnvironment` and `AgentHarness` interfaces and Cloudflare adapters. Egress recording (PRO-72) and truthful observed-evidence assembly (PRO-73) are in place. Build on the existing code and the documented interfaces — the packages are not stubs.

**Direction (2026-12-17): observation-first.** Outcome grading and expected-outcome authoring are canceled (PRO-74, PRO-75, PRO-76, PRO-77). The product presents recorded evidence of what the agent did — target-API interactions, commands, files, and research hosts — with no pass/fail verdict, score, failure taxonomy, or recommendations. The `Grader` interfaces and `expectedOutcomes` are dead code awaiting removal, not a foundation to build on. See `docs/agent-activity-pivot-decision.md`.

## Commands

From the repo root. `pnpm dev` runs the full local stack; build, lint, typecheck, and test fan out through Turborepo.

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

Which test runner owns which workspace is in _Testing_.

Operational detail for Workers, queue dispatch, worker recovery, Local Explorer SQL, and Railway deploys lives in **`docs/local-dev-runbook.md`**. Load it when the task involves `wrangler dev` or deploying the control plane.

## Conventions

### Public and internal IDs

Every customer-visible entity carries a `public_id` column alongside its auto-increment `id`: `table.string('public_id', 30).notNullable().unique()`, in the format `<resource prefix>_<15-char nanoid>` (e.g. `api_ZsIylPM6qgM`).

- **Generate** it in a `beforeCreate` hook on the Lucid model: `api.publicId ??= \`api_${nanoid(15)}\``. The `??=` lets seeders and factories pass explicit IDs.
- **Use** `public_id` as the stable customer-facing reference in URLs, API responses, and correlation.
- **Keep** the auto-increment `id` internal: out of customer-facing URLs, API responses, logs, artifacts, and agent/sandbox inputs.
- **The one exception** is `runInternalId` in the authenticated backend dispatch/queue contract, so the worker can look a run up directly. Pair it with `tenantId`, and validate both — plus the public IDs and the parent relationship — against Neon before use.
- When the worker needs to generate or validate public IDs, put the shared helper and prefix list in `packages/shared` rather than duplicating it.

### Multitenancy

Shared schema: every customer table carries `tenant_id` (UUID FK → `tenants.id`, indexed). Tenants use a UUID primary key and no `public_id` — a user-approved exception to the convention above.

- **Scoped models** — Api, AgentProfile, AgentProfileCredential, Evaluation, EvaluationRun, EvaluationStatusHistory, EvaluationRunStatusHistory, EvaluationOutbox — compose `withTenantScope()`, which overrides static `query()` to append `.where('tenant_id', ...)` and stamps `tenant_id` in a `beforeCreate` hook. `users` is not read-scoped; `users.tenant_id` is set explicitly during signup.
- **Tenant context** is ALS-backed (`app/services/tenant_context.ts`), seeded by `tenant_middleware` from `auth.user.tenantId`. It is **fail-closed**: a scoped query or create without a context throws. A tenant-scoped create always requires an active context, and a caller-supplied `tenantId` is rejected when it differs from the active one. Non-HTTP code (worker, console, tests) wraps work in `TenantContext.run(tenantId, fn)`.
- **Lucid 22 has no global scopes**, and `@beforeFetch`/`@beforeFind` hooks do not cover `query()` chains — every finder routes through static `query()`, which is why the mixin overrides it. Two gotchas: decorators are not allowed inside class expressions (register mixin hooks imperatively via `TenantScoped.boot()` + `TenantScoped.before(...)`), and string/UUID PK models need `static selfAssignPrimaryKey = true` or Lucid overwrites the id with sqlite's rowid.

### Shared contracts (`packages/shared/src`)

`src/index.ts` is a re-export barrel only. Put new types and helpers in the domain module: `common/` (shared id lists in `ids.ts`, `JsonValue`, internal unexported `guards.ts`), `pins/`, `target/`, `task/`, `credentials/` (metadata only, never raw secret fields), `evidence/`, `artifacts/`, `evaluation/` (the persisted resolved configuration snapshot), `status/`, `api/`, `dispatch/`, and `redaction.ts`.

To add a contract:

1. Add the type and its `validate*`, `is*`, `normalize*`, and `serialize*` functions to the domain module, following the existing pattern. `validate*` returns its issues array. A `validate*` export without the other three is a gap, unless it is a sub-validator used only inside another contract (for example `validateSdkTargetPin`).
2. Add a new module to the barrel only when you create a new file.
3. Put tests in `<domain>/<module>.test.ts` and reuse `src/fixtures/valid_contracts.ts`.
4. Import sibling domains by file path, not through the barrel, and keep the dependency graph acyclic (`common` <- `pins` <- `target` <- `task`; `artifacts` <- `evidence`).
5. Run the shared package's test, typecheck, and lint, then the root commands.

### Tooling

- **TypeScript end-to-end**, ESM only (`"type": "module"`). Use `.js` extensions in relative imports (NodeNext resolution).
- Follow `tsconfig.base.json`: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`. These are not negotiable.
- Package names use the `@api-agent-inspector/*` scope; internal deps use `workspace:*`.
- AdonisJS code uses `#` import aliases (`#controllers/*`, `#models/*`, `#services/*`; see `apps/api/package.json`) and [IoC container bindings](https://docs.adonisjs.com/guides/concepts/dependency-injection). Follow the existing layout: `app/controllers`, `app/models`, `app/middleware`, `config/`, `start/`, `database/migrations`.
- Lint: `@adonisjs/eslint-config` (+ `react`) in `apps/api`; `@eslint/js` + `typescript-eslint` in the worker and packages. Prettier with `@adonisjs/prettier-config` in `apps/api`, root Prettier elsewhere.
- Each Vitest workspace carries an explicit `vitest.config.ts`.
- Comments earn their place only when explicitly requested; prefer code that reads without them.
- When a second call site repeats the same group of arguments, extract a bundle type or helper in the same change. Do not leave it for review.
- `build/`, `dist/`, `.turbo/`, `.adonisjs/`, and `.env` files stay out of commits.

### Migrations

- **`database/schema.ts` is auto-generated** by `node ace schema:generate`, which runs after `node ace migration:run`. It is never hand-edited. Because `schema:generate` emits it unformatted, a bare `node ace migration:run` leaves `pnpm --filter api lint` failing on `prettier/prettier`. `dev.mjs` formats it after migrating (so root `pnpm dev` is safe); when you migrate by hand, run `pnpm exec prettier --write apps/api/database/schema.ts` before linting or committing.
- **SQLite round-trips poorly.** knex-sqlite implements `dropColumn` as a full table recreation, which breaks on tables referenced by foreign keys, and NOT NULL columns cannot be added to non-empty tables. While pre-production, fold schema changes into the original `createTable` migrations rather than shipping `alterTable` add-column migrations that must round-trip on sqlite.

### UI design system

All UI follows the design system, and the `design-system` skill must be loaded before creating or modifying any screen. The source of truth is the CSS custom properties in `apps/api/inertia/css/app.css`, alongside `.opencode/skill/design-system/DESIGN.md` (full style reference) and `tokens.json`. Screen-by-screen specs live in `docs/api-agent-readiness-ui-spec.md`.

## The boundary: controllers vs services

Lint enforces this; violations fail `pnpm --filter api lint`.

- **Controllers** (`apps/api/app/controllers`) are HTTP adapters: validate input, call services, translate results into Inertia/JSON responses (status codes, redirects, flash, view models, formatting). No `db.transaction()`, no multi-model writes.
- **Services** (`apps/api/app/services`) own use cases: transactions, multi-model writes, status transitions, external coordination such as dispatch. They take and return plain data/models, and import nothing from `#controllers/*`, `#middleware/*`, or `@adonisjs/core/http` — no `HttpContext`, request, response, session, or inertia.
- **Decision test:** if the logic had to run from a console command or the worker instead of HTTP, would it still make sense? If yes, it belongs in a service. Query fan-out for a view (`ListRecentEvaluationsService`) and shared create-then-dispatch flows (`SubmitEvaluationService`, which returns `dispatchError` instead of throwing so each surface translates the outcome) are service code by this test. Response-body serialization that serves a single HTTP surface may use a service (`EvaluationResponseService`); the reverse never happens.
- **Outgoing HTTP from a service** goes through a port + adapter + binding, because only adapters may import HTTP client packages or call global `fetch()`:
  1. Define the port in `app/clients/` as an abstract class (`OutboundHttpClient`) so it doubles as the container binding key, with request/response types shaped by what callers need rather than by what the client library offers.
  2. Implement the adapter in `app/clients/` (`AxiosOutboundHttpClient`) — the only files allowed to import `axios`, `node-fetch`, `got`, `undici`, `ky`, or `cross-fetch`.
  3. Bind port → adapter in `providers/` as a singleton (`outbound_http_client_provider.ts`, registered in `adonisrc.ts`), then resolve with `await app.container.make(OutboundHttpClient)` and allow constructor injection for tests via `container.swap(Port, () => new FakePort())` — `container.swap` takes class keys only, which is why the port is an abstract class.
- Extend the existing ports rather than adding parallel ones; a new outbound need that does not fit `OutboundHttpClient` gets a focused port in `app/clients/` following the same three steps.

Enforced by `eslint-plugin-boundaries` (`boundaries/dependencies`) plus custom rules in `apps/api/eslint-rules/boundary.mjs` (`boundary/no-http-in-services`, `boundary/no-db-transaction-in-controllers`, `boundary/no-http-client-in-services`), configured in `apps/api/eslint.config.js`. Fix a violation by moving the code to the right layer.

## Testing

Two runners, matched to each tool's strength. Do not migrate one to the other.

- **Japa (`node ace test`) for `apps/api`.** Its Adonis-specific plugins (`testUtils.db().migrate()`, `apiClient` with CSRF/session/auth cookies, db assertions) are the only sane choice for controllers, middleware, and models.
- **Vitest (`vitest run`) for `apps/worker` and `packages/*`.** These are framework-agnostic TS libraries, where Vitest's watch mode, `vi.mock`, snapshots, and coverage pay off.

| Layer                  | Tool                       | Scope                                                                                    |
| ---------------------- | -------------------------- | ---------------------------------------------------------------------------------------- |
| Unit                   | Vitest                     | `packages/shared` helpers/contracts, grader scoring logic, pure functions                |
| Unit (backend)         | Japa `unit` suite          | Models + hooks (e.g. `public_id` generation), services, transformers                     |
| Functional (API tests) | Japa `apiClient`           | Controllers + middleware + DB via real HTTP requests (`tests/functional`)                |
| Integration            | Vitest                     | Worker orchestrator against fake `ExecutionEnvironment`/`AgentHarness`/`Grader` adapters |
| Browser (E2E)          | Japa browser client        | Critical Inertia flows only (signup → login → create API)                                |
| Visual                 | Playwright screenshot loop | UI work per _Verification_ below (not part of `pnpm test`)                               |

Depth follows risk: graders and worker retry/idempotency/lease logic get the deepest coverage, controllers get breadth via functional tests, UI gets spot-check browser tests only.

- Graders and harness adapters are tested against recorded fixtures (`tests/fixtures/` per package), never real agent/API runs in CI.
- Execution-plane tests hit real Docker only behind `describe.skipIf(!process.env.DOCKER)`.
- Standardize Japa state reset on `testUtils.db().truncate()`, or per-test migration where schema churn demands it — one pattern per suite.
- SQLite via `.env.test` is fine for API functional tests; worker lease/claim semantics and any Postgres-specific SQL must be tested against real Postgres.

## Verification

Lint and typecheck prove the code compiles. They do not show that a flow runs. Ship evidence instead.

- **UI work ends on a screenshot loop.** Load the `design-system` skill and follow its "Verifying UI" section — server start off port 3333, the `screenshot.mjs` loop, and the token/leak checks.
- **Flow and backend work ends on the self-verification bundle.** Load the `self-verification` skill (`.opencode/skill/self-verification/SKILL.md`); it owns the `verify.mjs` workflow (`doctor` → `feature` flows → evidence bundle), DB read-back with `expectDb`, and the generated `feature-map.json` site map. Attach the bundle to the Linear issue.
- Port 3333 belongs to the user's `pnpm dev`. Bind elsewhere (e.g. `verify.mjs app start --port 3334`), and confirm with the user before killing whatever holds it.
- Changes to log lines are verified with the capture helpers in `docs/logging.md` (tests first), and a flow that emits them is checked with an `evaluationId` grep across the logs.

## Architecture

Keep the boundary intact:

```
AdonisJS on Railway = Control Plane
Dispatch Worker in Cloudflare Workers = Queue ingress (producer)
Evaluation Worker in Cloudflare Workers = Orchestrator (queue consumer)
Neon PostgreSQL = Durable system of record; D1 is not used
Cloudflare Queues = Run dispatch
Cloudflare Sandbox + R2 = Isolated execution + artifacts
```

- **The worker's orchestration core depends on interfaces.** Cloudflare Queue, Hyperdrive, and Sandbox bindings are isolated in the Worker entrypoint and adapters; Sandbox SDK access sits behind the `ExecutionEnvironment` adapter (`packages/execution`).
- **The Evaluation Worker coordinates runs; it does not execute local child processes.** Agent CLIs run inside Cloudflare Sandbox through `ExecutionEnvironment`.
- **A Queue consumer invocation is capped at 15 minutes.** Decide whether longer runs need Cloudflare Workflows before relying on one invocation for a full evaluation.
- **Durable state is Neon PostgreSQL**; the sandbox is ephemeral execution state, and logs/artifacts go to R2 before teardown.
- **AdonisJS owns control-plane state** and Neon is the system of record. Queue messages carry public evaluation/run IDs plus `runInternalId` and `tenantId` for lookup — never full configuration or credentials. The worker validates them and reloads persisted state from Neon.
- **The Dispatch Worker stays the ingress** so the control plane never holds a Queues API token. The control plane commits evaluation/run records to Neon, then sends one dispatch request per evaluation to the Dispatch Worker, which validates the service token and publishes one message per run via `sendBatch()` (100 per call). AdonisJS waits for that acceptance before returning `202`. The Evaluation Worker is a separate deployable, queue-only, with no public HTTP surface. Store the shared dispatch service token as a backend secret in both the Railway `api` service and the Dispatch Worker. CDC, `LISTEN`/`NOTIFY`, an outbox relay, and database polling all require a new architecture decision.
- **Database commit and Queue publication are not atomic.** Rely on idempotent submission retries and worker leases with duplicate protection; a run committed but not published needs a client retry or manual redispatch.
- **No artifact writes after lease loss.** Worker artifact writes go through `leaseFencedArtifactStore`, which refuses once the attempt has lost its lease. R2 keys carry the attempt number and a re-claim reuses it, so a stale holder's write can overwrite a newer holder's object. Finalizers (`Effect.onExit`) also run on lease loss and timeout, so gate any write inside one on the lease. Two checks enforce this: ESLint `boundary/no-artifact-store-access` allows store access only in `artifact_collection.ts`, and the type `FencedArtifactStore` rejects an unfenced store at the `ArtifactSink`.
- **Neon endpoints:** pooled for AdonisJS runtime traffic on Railway (`DB_HOST`), direct for migrations or anything needing session-level behavior. The Evaluation Worker gets a Hyperdrive binding. Neon credentials stay in backend secrets, never reaching an agent sandbox.
- **Extend the documented abstractions** rather than inventing parallel ones: `ExecutionEnvironment` (`packages/execution`) — create/writeFile/readFile/exec/collectArtifacts/destroy; `AgentHarness` (`packages/agents`) — `run(AgentRunInput): Promise<AgentRunResult>`; `Grader` (`packages/graders`) — `run(GraderInput): Promise<GraderResult>`. New types and contracts go in `packages/shared`, consumed from the worker and `packages/*`.

### Contract ownership

- `packages/execution` owns `ExecutionEnvironment`; `packages/agents` owns `AgentHarness` (and depends on execution); `packages/graders` owns `Grader`/`GraderResult`; `packages/shared` owns persisted configuration and artifact references.
- The worker owns the persistence port and the run-execution module; its Neon/Hyperdrive and Cloudflare (bindings, Sandbox Durable Object, R2) implementations are adapters, never imported by the orchestration core.
- Domain packages never expose Cloudflare types; `eslint.domain-rules.mjs` (shared by every `packages/*` lint config) blocks `@cloudflare/*`/`cloudflare:*` imports and Cloudflare runtime type names in `src/`. Provider limits such as instance sizes are mapped inside the adapter, and the port exposes a capability check (`assertResourceLimitsSupported`). An artifact reference carries a `storage` implementation identifier (such as `r2`) plus a generic `key`, content type, and size; provider-specific addressing and storage operations stay inside the adapter.

Exact file paths drift on reorg — the technical design's "Worker contract ownership and bindings" section and `graphify-out/` carry the current map; confirm a path in the tree before trusting it.

## Evaluation principles

Non-negotiable design constraints from the product brief:

- **Measure real outcomes, not generated code looking plausible.** Graders verify observable behavior — API responses, provider/DB state, UI results — not code shape.
- **Deterministic graders decide.** LLM judging may summarize evidence later, never pass/fail.
- **Evidence is first-class.** Every result carries pass/fail/partial status, expected vs observed behavior, structured values, duration, failure category, and evidence references. A bare score is never stored.
- **Classify failures** and distinguish API/DX weakness from agent weakness, environment weakness, infrastructure failure, and grader failure.
- **Fairness:** API version, docs version, SDK version, repository, task instructions, credentials, runtime, network policy, graders, timeout, and resource limits all stay constant across agents.
- **The worker is idempotent and retry-safe:** unique run IDs, attempt numbers, lease/claim, explicit state transitions, duplicate-result protection, cleanup in `finally`. Retry infrastructure failures, not ordinary task failures.

## Security

- Customer secrets stay away from the frontend, task instructions, and repositories.
- Credentials are evaluation-scoped; prefer short-lived credentials or a credential proxy.
- Logs and artifacts are redacted.
- Redact free text only. Attempt results go through `AttemptRedactor.result()`, which lists each field explicitly. Do not run a generic walk over a whole object: identifiers, digests, enums, and artifact keys must stay exact, and a short registered secret matches inside them. `AttemptRedactor.text()` takes a `FreeText` value, so the compiler rejects a plain string. Wrap a value with `freeText()` only when it is free text.
- Command execution is restricted and file paths are validated. Outbound network access is unrestricted by default for evaluation sandboxes (product decision: agents reproduce a real developer's network conditions); a target may opt into a host allowlist through `networkPolicy`.
- Internal execution routes (`/internal/...`) use service-to-service auth, plus request IDs, audit logs, rate limits, and command timeouts.
- Evidence and artifacts have retention policies.

## Scope

Build to MVP, not ahead of it. Out of scope for now: large agent leaderboards, a generic benchmark marketplace, automatic documentation rewriting, LLM judging as the foundation, hundreds of tasks per API, many harnesses, complex live-streaming UI, full CI/CD integration, and public badges. Start with ~5 tasks and 2 harnesses.

Design decisions still open are listed in the technical design ("Open technical questions") and the product brief ("Key open questions"). When a task depends on one, take the simplest option consistent with the phases in the technical design and surface the decision rather than silently inventing a contract.

## Pointers

- **Product and architecture:** `docs/api-agent-readiness-product-brief.md` — why the product exists, primitives, MVP scope. `docs/api-agent-readiness-technical-design-updated.md` — stack, architecture, abstractions, lifecycle. `README.md` — monorepo layout and commands.
- **UI:** `docs/api-agent-readiness-ui-spec.md` (screen specs), `.opencode/skill/design-system/` (`DESIGN.md`, `tokens.json`, and the CSS variables in `apps/api/inertia/css/app.css`).
- **Local development:** `docs/local-dev-runbook.md` — Workers, queue dispatch, recovery cron, Local Explorer SQL, Railway deploys.
- **Logging:** `docs/logging.md` — event naming, the `evaluationId` trail, per-runtime log calls, and how to verify log output. Read it before adding or changing a log line. Every event the worker logs needs a catalog row; `apps/worker/src/logging_catalog.test.ts` fails when one is missing. A new event also needs a capture test (see `orchestrator.test.ts`, "logs a failed evidence collection"). Events without a test are listed in that file's `knownUntestedEvents`; the list may only shrink, and the test fails when an event gains a test but stays listed.
- **Linear:** <https://linear.app/projectsmarlon/project/api-agent-inspector-bb83aa354eb0>. Existing issues are the task history; query them when you have a question about previous work or decisions, not to hunt for a match.

### graphify

A knowledge graph at `graphify-out/` holds god nodes, community structure, and cross-file relationships.

- For codebase questions, run `graphify query "<question>"` when `graphify-out/graph.json` exists; use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for a focused concept. Each returns a scoped subgraph, much smaller than GRAPH_REPORT.md or raw grep.
- `graphify-out/wiki/index.md` is the entry point for broad navigation instead of raw source browsing.
- `GRAPH_REPORT.md` is for broad architecture review, or when query/path/explain surface too little.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost). Dirty graphify-out files after a hook or incremental update are expected.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
