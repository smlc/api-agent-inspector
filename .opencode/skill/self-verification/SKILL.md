---
name: self-verification
description: Use when verifying your own work in the API Agent Inspector before code review or when a task touches UI/routes/flows — before claiming a change works, and any time you need to launch the Inertia dashboard or a Cloudflare Worker, diagnose whether an instance is worth driving, drive a feature flow, check logs, assert API/Inertia/DB state, or capture screenshots as evidence. Provides a Feature Map (a machine-readable site map plus generated per-feature recipe pages) and a Playwright CLI that launches, diagnoses, drives flows, and writes an evidence bundle.
---

# Self-Verification: Feature Map + Verification CLI

The goal is to replace "lint passed, so it probably works" with **hard evidence**. Two parts:

1. **Feature Map** — a site map of the app. `feature-map.json` is **canonical**; `FEATURE-MAP.md` and `features/*.md` are **generated** from it. It records every feature, the exact DOM handles to reach it, the user entry points, keyboard shortcuts, runnable flows, and known gotchas.
2. **Verification CLI** — `verify.mjs` launches (or attaches to) the app, diagnoses readiness, drives the mapped flows with Playwright + system Chrome, and captures screenshots, console errors, network responses, Inertia payloads, and database assertions into an evidence bundle.

Everything lives in this skill directory:

```
.opencode/skill/self-verification/
  SKILL.md              # this file — launch, doctor, drive, evidence, cleanup, helpers
  feature-map.json      # CANONICAL map (edit the JSON, never the Markdown)
  FEATURE-MAP.md        # generated route/element index — do not hand-edit
  features/             # generated per-feature recipe pages — do not hand-edit
    README.md           #   generated index
    <feature>.md        #   Sub-features / How to get to it / Driving it / Gotchas
  scripts/
    feature-map.mjs     # check | sync | render | find | show
    verify.mjs          # doctor | health | app | auth | shot | flows | db | feature
    lib/shared.mjs
    lib/db.mjs
```

Scripts are plain Node ESM with no dependencies; run them with `node` from the repo root.

## Launch

Verification needs a database, an up-to-date schema, and the app serving. From the repo root:

```sh
docker compose up -d --wait postgres                 # 1. database (compose.yaml)
pnpm --filter api exec node ace migration:run        # 2. schema (uses DB_* from apps/api/.env)
pnpm --filter api dev:portless                       # 3. app under test -> https://api.localhost:1355
portless list                                        # active URL (branch-prefixed in git worktrees)
```

- Root `pnpm dev` does all three (Compose Postgres, migrations, API) and is the fastest path to a usable state, but it binds the API to the **reserved** port 3333 — only use it when you are not also driving 3333.
- There is **no seed data**. `verify.mjs auth` creates a throwaway tenant/user through the real signup flow.
- **Readiness is not "the process answers".** A database can accept connections while still running its init scripts, and portless can proxy a 404 when no app is behind it. Prove readiness with `doctor` (below); an HTTP 2xx from `/` alone is not enough.
- Teardown: if you started the app with `verify.mjs app start`, stop it with `verify.mjs app stop` (see [Cleanup](#cleanup)). Leave the user's own server and any Compose container you did not start running.
- Base URL resolution order: `--base-url` → `$SELF_VERIFY_BASE_URL` → the URL pinned by `app start --port` → `feature-map.json` `app.baseUrl.default`.
- **Port 3333 is reserved** for the user's permanently running dev server. Never bind to it and never kill processes listening on it. Reading state from it is fine (`--base-url http://localhost:3333`).
- On a machine where the user's server already owns 3333, start the verification instance directly on a free port: `verify.mjs app start --port 3334`. That runs the plain dev command (`app.plainDevCommand`) with `PORT`/`APP_URL` set and pins the base URL, so later `doctor`/`feature`/`db` calls pick it up without repeating `--base-url`. Use this instead of hand-starting `node ace serve` — the portless URL (`app.devCommand`) can be unreachable or hold a stale registration.

## Doctor

One read-only check that answers **"is this instance worth driving?"**

```sh
node .opencode/skill/self-verification/scripts/verify.mjs doctor
```

It prints the resolved base URL and its source, then reports:

- app reachable at the base URL — status and whether the Inertia mount (`data-page="app"`) is present — **hard failure**
- Playwright loadable — **hard failure**
- whether the base URL is on the reserved port 3333 (read-only use is fine; never bind or kill it)
- liveness of a tracked `app.pid` (stale after an interrupted `app start`)
- saved auth state present and still valid (warns; public flows still work without it)
- database reachable, with the resolved connection source (warns)
- feature-map drift via `feature-map.mjs check` (warns)

It exits non-zero on a hard failure and prints the launch command. Run `doctor` first whenever the app looks off, before changing code or blaming a flow.

## Drive

Given an issue or acceptance criterion:

1. **Locate the feature.** Turn vague input into concrete navigation steps, then read the generated recipe page.
   ```sh
   node .opencode/skill/self-verification/scripts/feature-map.mjs find "create api"
   node .opencode/skill/self-verification/scripts/feature-map.mjs show overview.get-started
   # or read .opencode/skill/self-verification/features/<feature>.md
   node .opencode/skill/self-verification/scripts/verify.mjs flows
   ```
2. **Execute the flow and collect evidence.**
   ```sh
   node .opencode/skill/self-verification/scripts/verify.mjs doctor
   node .opencode/skill/self-verification/scripts/verify.mjs auth                     # save a session once
   node .opencode/skill/self-verification/scripts/verify.mjs feature overview.get-started --flow open-close-escape
   node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow start --allow-mutating
   ```
3. **Prove it.** Read `result.json` and the screenshots under the printed evidence directory. Iterate until the flow passes. Attach the `result.json` and key screenshots to the task as verification evidence.

If a feature or assertion your change affects is **not** in the map, add it (see [Extending the map](#extending-the-map)) — an unmapped feature cannot be verified.

Cloudflare Workers (`apps/dispatch-worker`, the evaluation worker) have no UI and are not in the feature map; drive them with `wrangler dev` + `curl` per [Verifying Cloudflare Workers](#verifying-cloudflare-workers-appsdispatch-worker).

## Evidence

Each `feature` run writes a bundle to `apps/api/tmp/self-verify/<timestamp>-<feature.flow>/` (gitignored):

- `result.json` — status, per-step expected vs observed + duration, `failureCategory` (`assertion` | `selector` | `timeout` | `console_error` | `network` | `database` | `environment`), `consoleErrors`, `networkSummary`, `lastInertia`, screenshot paths, and the SQL + rows of any `expectDb` step.
- `network.json` — every request/response (method, url, status, location).
- `console.log` — raw and filtered console/page errors.
- `screenshots/*.png` — step screenshots plus `failure-full.png` on failure.

`failureCategory: environment` (e.g. a Vite dep chunk `ERR_FAILED`) means retry rather than change code.

**Proof standards** — a pass is only evidence when it meets these:

- Exercise the **real user path** the map describes (signup, the modal, the setup form), not internal setters, direct DB writes, or test-only endpoints. A proof that drives one convenient entry point is incomplete when the feature page lists others.
- Capture the **action and the resulting state**, not only the final screen; keep the step screenshots.
- Verify **side effects** alongside what is visible: persisted rows (`expectDb`), the Inertia flash (`expectInertia`), and network responses (`expectResponse`) — not just rendered text.
- A `screenshot` or a success banner alone is not proof; reopen the entity or read the row it should have changed.
- Mock only where a production boundary already isolates the external system. Do not weaken a flow to make it pass; when a precondition is missing, report it and fix the data (re-run `auth`) instead.
- When the safe path is a dry-run or test mode, observe what it actually skips (files, network, DB rows) rather than trusting its name.

## Cleanup

- Stop only what you started: `verify.mjs app stop` uses the tracked `app.pid`. Never kill by process name, and never kill the user's 3333 server.
- Stop any `wrangler dev` you launched. Delete `.wrangler/state` only to reset stuck local Queue/binding state.
- Cleanup removes instances and scratch state; it **never** removes evidence. Bundles under `apps/api/tmp/self-verify/<run>/` survive teardown — confirm they still exist after cleanup before reporting.
- Mutating flows write to the dev database; if you used `--allow-write` to fabricate state (e.g. an expired lease), restore it afterwards.

## Helpers

All helpers are plain Node ESM with no dependencies; run them from the repo root.

| Helper                                     | Invocation                                                                        | Purpose                                                                                                            |
| ------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `scripts/verify.mjs`                       | `node .opencode/skill/self-verification/scripts/verify.mjs <command>`             | `doctor`, `health`, `auth`, `shot`, `flows`, `feature`, `db`, `app start/stop/status/logs`                         |
| `scripts/feature-map.mjs`                  | `node .opencode/skill/self-verification/scripts/feature-map.mjs <command>`        | `check`, `sync`, `render`, `find`, `show`                                                                          |
| `feature-map.json`                         | edited by hand                                                                    | Canonical map (routes, features, elements, flows, gotchas)                                                         |
| `FEATURE-MAP.md`, `features/*.md`          | generated by `feature-map.mjs render`                                             | Human-readable index and per-feature recipes. Do not hand-edit.                                                     |

## Querying the database

Backend work is not proven by UI assertions alone. `verify.mjs db` runs read-only SQL against **the database the app is configured to write to**, and `expectDb` asserts inside a flow:

```sh
node .../verify.mjs db "select id, status, fencing_token from evaluation_runs order by id desc limit 5"
node .../verify.mjs db --json "select count(*) as n from evaluation_run_attempts"
node .../verify.mjs db --file path/to/query.sql
```

- Connection resolution: `--database-url` → the app's `DB_CONNECTION` (`apps/api/.env`): `sqlite` reads `DB_FILE` (default `apps/api/tmp/db.sqlite3`) via `node:sqlite`; `pg` builds a Postgres URL from `$DATABASE_URL` → `DB_*` (`apps/api/.env`) → `LOCAL_PG_*` (`compose.yaml`). The resolved source and file path are printed — check it matches where the app writes.
- The default dev app runs **SQLite** (`apps/api/.env` sets `DB_CONNECTION=sqlite`), so no Compose Postgres is needed to read back app state. Bring up Postgres only when `DB_CONNECTION=pg`: `docker compose up -d --wait postgres`, then `pnpm --filter api exec node ace migration:run --connection=pg`.
- Passing `--database-url` while `apps/api/.env` runs SQLite queries a **different** database than the app wrote to; the tool warns when you do.
- **Read-only by default, enforced by the connection.** Without `--allow-write`, every query runs in a `READ ONLY` transaction (Postgres) or a read-only handle (SQLite), and multi-statement SQL is refused. Statements that do not start with `SELECT`/`WITH`/`EXPLAIN`/`SHOW`/`TABLE`/`VALUES` are refused before they run. Use `--allow-write` when fabricating state to exercise a branch (e.g. expiring a lease), and restore it afterwards.
- **Production is always read-only.** `db --prod` queries `PROD_DATABASE_URL`, and `--allow-write` is refused there. Any connection equal to `PROD_DATABASE_URL` gets the same treatment. Run the guard tests with `node --test .opencode/skill/self-verification/scripts/lib/db.test.mjs`.
- Flow SQL may use Postgres casts (`count(*)::int`); they are stripped on SQLite, so one flow assertion holds on both connections. Numeric results compare numerically, so a `bigint` string from Postgres still matches a number.
- `verify.mjs app` can manage a server you start yourself:
  ```sh
  node .../verify.mjs app start --port 3334   # detached on a free port; pins the base URL
  node .../verify.mjs app logs --grep error --tail 100
  node .../verify.mjs app status
  node .../verify.mjs app stop
  ```

## Authentication

`verify.mjs auth` runs the signup flow (creating a throwaway tenant/user), then saves a Playwright storage state to `apps/api/tmp/self-verify/auth.state.json`. Authenticated flows reuse it automatically.

- `verify.mjs auth --login` instead requires `SELF_VERIFY_EMAIL` / `SELF_VERIFY_PASSWORD`.
- Pass `--no-storage-state` for public flows; `--storage-state <path>` to override.
- Mutating flows change the dev database. Some flows only pass from the right starting state (e.g. `create-api` needs a tenant with **0** APIs; `evaluations.new` needs **>= 1** API and **>= 1 ready agent profile**). A profile is ready only after its provider key passes a live check against the provider, so a fresh tenant without a real provider key cannot start an evaluation: `evaluations.new` start/configure, `overview.dashboard`, and any flow that needs an evaluation are blocked there. Record that as `verified-unreachable` with this prerequisite. Re-run `verify.mjs auth` to get a fresh tenant when a flow reports a precondition mismatch. Mutating flows refuse to run without `--allow-mutating`.

## Feature Map format (`feature-map.json`)

- `app` — base URL, dev command, evidence dir, auth flows.
- `routes[]` — `id`, `methods`, `path`, `page`, `auth`, `intent`. Grounded in `sources.routes`.
- `features[]` — `id`, `name`, `route`, `intent`, `description`, `preconditions`, `entry`, `userPov[]` (user entry points), `subFeatures[]` (`id` + one-line `description`), `gotchas[]`, `elements[]`, `shortcuts[]`, `flows[]`.
  - `elements[]` — `id`, `selector` or `role`+`name`, `marker` (a literal string that must appear in `source`), `source` (`file:line`), `stable`, `description`.
  - `shortcuts[]` — `keys`, `when`, `effect`, `source`.
  - `flows[]` — `id`, `name`, `mutating`, `steps[]`.

`description`, `userPov`, `subFeatures`, and `gotchas` are the source for the generated `features/<feature>.md` recipe page; `check` warns when a feature omits `gotchas` or `userPov`.

### Selector policy

Prefer, in order: **role + accessible name → id → aria-label → semantic class**. `stable: false` means the element has no id/role/aria hook. Add a `data-testid` **only** when nothing stable exists, then re-run the UI validation loop. Never invent selectors — verify them against the rendered DOM via a flow or `shot`.

### Flow step verbs

| `do`                    | Fields                   | Meaning                                                                                                                                        |
| ----------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `goto`                  | `path`                   | Navigate to `baseUrl + path`.                                                                                                                  |
| `setViewport`           | `width`, `height`        | Resize.                                                                                                                                        |
| `fill` / `type`         | `target`, `value`        | Fill an input.                                                                                                                                 |
| `select`                | `target`, `value`        | Choose a `<select>` option.                                                                                                                    |
| `click`                 | `target`, `position?`    | Click; waits for URL change. Use `position` `{x,y}` when the element's center is covered (e.g. a full-screen overlay behind a centered modal). |
| `press`                 | `keys`, `target?`        | Keyboard press (`Escape`, `Enter`).                                                                                                            |
| `wait`                  | `ms`                     | Pause.                                                                                                                                         |
| `assertVisible`         | `target`, `state?`       | Visible. `state` asserts the class name contains the token (e.g. `open` → `sidebar--open`).                                                    |
| `assertHidden`          | `target`                 | Hidden.                                                                                                                                        |
| `assertText`            | `text`, `target?`        | Body or element contains text.                                                                                                                 |
| `assertUrl`             | `path`                   | URL contains path.                                                                                                                             |
| `expectInertia`         | `path`, `equals?`        | Dot-path into the Inertia payload. **Flash is top-level**: `flash.success`, not `props.flash.success`.                                         |
| `expectResponse`        | `urlIncludes`, `status?` | A recorded network response matches.                                                                                                           |
| `expectNoConsoleErrors` | —                        | No non-ignorable console/page errors.                                                                                                          |
| `expectDb`              | `query`, `rowCount?`, `minRows?`, `row?`, `anyRow?`, `column?`, `values?`, `inertia?` | Run a read-only SQL query and assert on its rows. `row` matches columns of the first row; `column` + `values` compares one column across all rows in order. `inertia` compares the first row's `column` (default: first column) to an Inertia dot-path — the UI↔DB cross-check. |
| `screenshot`            | `name`, `full?`          | Full-page screenshot into the bundle.                                                                                                          |

`target` is `@elementId` (resolved from the feature's `elements`), a CSS string, or `{ "role": "...", "name": "..." }`. Values and `expectDb.query` support tokens: `{{unique}}`, `{{timestamp}}`, `{{runId}}`, `{{baseUrl}}`, `{{env:NAME}}`, and `{{inertia:props.path}}` (a value from the current page payload, e.g. `{{inertia:props.recentEvaluations.0.id}}` — use it to scope SQL to the signed-in tenant without a hardcoded id).

## Maintaining the map

`feature-map.json` is canonical; `FEATURE-MAP.md` and `features/*.md` are generated. After changing routes or UI:

```sh
node .opencode/skill/self-verification/scripts/feature-map.mjs check    # drift report, exit 1 on drift
node .opencode/skill/self-verification/scripts/feature-map.mjs sync     # add route stubs, mark stale, re-render
node .opencode/skill/self-verification/scripts/feature-map.mjs render   # regenerate FEATURE-MAP.md + features/
```

`check` validates: code routes ↔ map routes, page files exist, every element `source` exists and contains its `marker`, every flow `@target` resolves, and (as warnings) every feature has `gotchas` and `userPov`. `sync` never deletes; it marks removed routes `stale` and appends `needsEnrichment` stubs for new ones. `render` and `sync` regenerate `FEATURE-MAP.md` and every `features/*.md` page (and remove generated pages for features that no longer exist).

### Extending the map

1. Add the feature (or element/flow) to `feature-map.json`, including `description`, `userPov`, `subFeatures`, and `gotchas`.
2. Set `source` to `path:line` and `marker` to a literal that must exist in that file.
3. Run `check`; fix until in sync.
4. Run `render`, then run the new flow and confirm it passes.

## Verifying Cloudflare Workers (`apps/dispatch-worker`)

Workers are not part of the feature map (no UI); verify them with this loop instead:

1. **Unit-test the handler** (fast, no workerd):
   ```sh
   pnpm --filter @api-agent-inspector/dispatch-worker test   # vitest run
   ```
2. **Run on real workerd and exercise with curl**:
   ```sh
   pnpm --filter @api-agent-inspector/dispatch-worker dev   # wrangler dev -> http://localhost:8787
   curl -s -w "\nHTTP %{http_code}\n" http://localhost:8787/ # assert body + status
   ```
3. **Validate the bundle** without deploying:
   ```sh
   cd apps/dispatch-worker && npx wrangler deploy --dry-run
   ```

Rules:

- `wrangler dev` needs no Cloudflare login (local workerd); local binding state persists in `.wrangler/state` — delete it to reset (e.g. stuck local Queues).
- `wrangler dev --remote` requires `wrangler login`; `wrangler tail` streams logs from a **deployed** worker only.
- Never bind to 3333; if 8787 is busy use `wrangler dev --port <port>`. Run `wrangler dev` in the background, `curl` the endpoint, then kill it before finishing.
- **Evidence:** save the curl output (body + HTTP status) and vitest output as verification, the same way screenshots back UI claims. A change to worker behavior is not "done" until a real request through workerd returns the expected response.
- Also run `pnpm lint` and `pnpm typecheck` at the repo root — Effect code often fails only at typecheck (e.g. `Context.Service` needs **two** type params: `Context.Service<Name, Interface>()("id")`).

## Layer boundary checks (controller vs service)

The controller/service boundary in `apps/api` is lint-enforced — evidence, not convention:

- `eslint-plugin-boundaries` (`boundaries/dependencies`) — services (`app/services`) must not depend on controllers, middleware, or `@adonisjs/core/http`.
- Custom rules in `apps/api/eslint-rules/boundary.mjs` — `boundary/no-db-transaction-in-controllers`, `boundary/no-http-in-services`, and `boundary/no-http-client-in-services` (outgoing HTTP must go through a port in `app/clients/` + adapter + provider binding, never a direct `axios`/`fetch` import in services).
- When a change touches controllers or services, run `pnpm --filter api lint` and include its output as verification evidence. If lint fails on a boundary rule, **move the code to the right layer** (transaction/multi-write/external coordination → service; HTTP shape/flash/redirects/view models → controller). Never disable or bypass the rule.
- Decision test: "would this logic still make sense if it ran from a console command or the worker instead of HTTP?" If yes → service.

## Gotchas (learned the hard way)

- Adonis Inertia puts **`flash` at the top level** of the page payload, not under `props`.
- A `session.flash()` key other than `success`/`error` reaches the client only once exposed in `InertiaMiddleware.flash()`.
- The dev asset `version` in the payload is always `1`; do not assert on it.
- `script[data-page="app"]` is **not updated** after client-side Inertia navigation. `expectInertia` therefore reads the `X-Inertia` XHR response body; do not parse the DOM tag for post-navigation flash.
- Vite HMR websocket errors (`WebSocket ... failed`, `WebSocket closed without opened`) and favicon 404s are expected through portless and are filtered. Do not treat them as failures.
- A centered modal covers the middle of a full-screen overlay; click the overlay at a corner `position`.
- The overview page has three states (get-started / first-evaluation / full dashboard); which elements exist depends on tenant data. Per-feature traps are in each `features/<feature>.md` **Gotchas** section.
- UI changes still require the `design-system` skill (its "Verifying UI" section). This skill gives evidence; it does not replace design review.
