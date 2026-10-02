---
name: self-verification
description: Use when verifying your own work before code review or when a task touches UI/routes/flows — before claiming a change works, and any time you need to run the app, drive a feature, check logs, assert API/payload state, or capture screenshots as evidence. Provides a Feature Map (a machine-readable site map of the app) plus a Playwright CLI that executes feature flows and writes an evidence bundle.
---

# Self-Verification: Feature Map + Verification CLI

The goal is to replace "lint passed, so it probably works" with **hard evidence**. Two parts:

1. **Feature Map** — a materialized memory / site map of the app. It records every feature, the exact DOM elements and selectors to reach it, keyboard shortcuts and action triggers, and what each feature is meant to do.
2. **Verification CLI** — runs the app (or attaches to it), drives those flows with Playwright + system Chrome, and captures screenshots, console errors, network responses, and Inertia payloads into an evidence bundle.

Everything lives in this skill directory:

```
.opencode/skill/self-verification/
  SKILL.md              # this file
  feature-map.json      # CANONICAL map (edit the JSON, not the Markdown)
  FEATURE-MAP.md        # generated human-readable index — do not hand-edit
  scripts/
    feature-map.mjs     # check | sync | render | find | show
    verify.mjs          # health | app | auth | shot | flows | feature
    lib/shared.mjs
```

Scripts are plain Node ESM with no dependencies; run them with `node` from the repo root.

## The loop: locate → execute → prove

Given an issue or acceptance criterion:

1. **Locate the feature.** Query the map to turn vague input into concrete navigation steps.
   ```sh
   pnpm --filter api dev:portless   # the app under test (see "Running the app")
   node .opencode/skill/self-verification/scripts/feature-map.mjs find "create api"
   node .opencode/skill/self-verification/scripts/feature-map.mjs show overview.get-started
   node .opencode/skill/self-verification/scripts/verify.mjs flows
   ```
2. **Execute the flow and collect evidence.**
   ```sh
   node .opencode/skill/self-verification/scripts/verify.mjs health
   node .opencode/skill/self-verification/scripts/verify.mjs auth                     # save a session once
   node .opencode/skill/self-verification/scripts/verify.mjs feature overview.get-started --flow open-close-escape
   node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow start --allow-mutating
   ```
3. **Prove it.** Read `result.json` and the screenshots under the printed evidence directory. Iterate until the flow passes. Attach the `result.json` and key screenshots to the Linear issue as verification evidence.

If a feature or assertion your change affects is **not** in the map, add it (see "Extending the map") — an unmapped feature can't be verified.

## Running the app

- Start it with `pnpm --filter api dev:portless` (`https://api.localhost:1355`). Run `portless list` for the active URL; in git worktrees the branch name is prefixed.
- **Port 3333 is reserved** for the user's permanently running dev server. Never bind to it and never kill processes listening on it. Connecting to it to read state is fine: `--base-url http://localhost:3333`.
- Base URL resolution order: `--base-url` → `$SELF_VERIFY_BASE_URL` → `feature-map.json` `app.baseUrl.default`.
- Port 3333 is reserved, so on a machine where the user's server is already up, start a second instance on a free port for verification: set `PORT`/`APP_URL` (e.g. `3334`) and pass `--base-url http://localhost:3334`.

## Querying the database

Backend work is not proven by UI assertions alone. `verify.mjs db` runs read-only SQL against the local Postgres, and `expectDb` asserts inside a flow:

```sh
node .../verify.mjs db "select id, status, fencing_token from evaluation_runs order by id desc limit 5"
node .../verify.mjs db --json "select count(*)::int as n from evaluation_run_attempts"
node .../verify.mjs db --file path/to/query.sql
```

- Connection resolution: `--database-url` → `$SELF_VERIFY_DATABASE_URL` → `$DATABASE_URL` → `DB_*` from `apps/api/.env` → `LOCAL_PG_*` from `compose.yaml`. The resolved source is printed.
- **Read-only by default.** Statements that do not start with `SELECT`/`WITH`/`EXPLAIN`/`SHOW`/`TABLE`/`VALUES` are refused unless you pass `--allow-write`. Use it when fabricating state to exercise a branch (e.g. expiring a lease), and restore it afterwards.
- Cast in SQL when comparing numbers: `bigint` comes back as a string, so use `fencing_token::int`.
- Bring the database up first: `docker compose up -d --wait postgres`, then `pnpm --filter api exec node ace migration:run` with the same `DB_*` variables the dev stack uses.
- `verify.mjs app` can manage a server you start yourself:
  ```sh
  node .../verify.mjs app start            # detached; logs -> apps/api/tmp/self-verify/app.log
  node .../verify.mjs app logs --grep error --tail 100
  node .../verify.mjs app status
  node .../verify.mjs app stop
  ```

## Authentication

`verify.mjs auth` runs the signup flow (creating a throwaway tenant/user), then saves a Playwright storage state to `apps/api/tmp/self-verify/auth.state.json`. Authenticated flows reuse it automatically.

- `verify.mjs auth --login` instead requires `SELF_VERIFY_EMAIL` / `SELF_VERIFY_PASSWORD`.
- Pass `--no-storage-state` for public flows; `--storage-state <path>` to override.
- Mutating flows change the dev database. Some flows only pass from the right starting state (e.g. `create-api` needs a tenant with **0** APIs; `evaluations.new` needs **>= 1** API). Re-run `verify.mjs auth` to get a fresh tenant when a flow reports a precondition mismatch. Mutating flows refuse to run without `--allow-mutating`.

## Feature Map format (`feature-map.json`)

- `app` — base URL, dev command, evidence dir, auth flows.
- `routes[]` — `id`, `methods`, `path`, `page`, `auth`, `intent`. Grounded in `sources.routes`.
- `features[]` — `id`, `name`, `route`, `intent`, `preconditions`, `entry`, `elements[]`, `shortcuts[]`, `flows[]`.
  - `elements[]` — `id`, `selector` or `role`+`name`, `marker` (a literal string that must appear in `source`), `source` (`file:line`), `stable`, `description`.
  - `shortcuts[]` — `keys`, `when`, `effect`, `source`.
  - `flows[]` — `id`, `name`, `mutating`, `steps[]`.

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
| `expectDb`              | `query`, `rowCount?`, `minRows?`, `row?`, `anyRow?`, `column?`, `values?` | Run a read-only SQL query and assert on its rows. `row` matches columns of the first row; `column` + `values` compares one column across all rows in order. |
| `screenshot`            | `name`, `full?`          | Full-page screenshot into the bundle.                                                                                                          |

`target` is `@elementId` (resolved from the feature's `elements`), a CSS string, or `{ "role": "...", "name": "..." }`. Values support tokens: `{{unique}}`, `{{timestamp}}`, `{{runId}}`, `{{baseUrl}}`, `{{env:NAME}}`.

## Evidence bundle

Written to `apps/api/tmp/self-verify/<timestamp>-<feature.flow>/` (gitignored):

- `result.json` — status, per-step expected vs observed + duration, `failureCategory` (`assertion` | `selector` | `timeout` | `console_error` | `network` | `database` | `environment`), `consoleErrors`, `networkSummary`, `lastInertia`, screenshot paths, and the SQL + rows of any `expectDb` step.
- `network.json` — every request/response (method, url, status, location).
- `console.log` — raw and filtered console/page errors.
- `screenshots/*.png` — step screenshots plus `failure-full.png` on failure.

`failureCategory: environment` (e.g. a Vite dep chunk `ERR_FAILED`) means retry rather than change code.

## Maintaining the map

`feature-map.json` is canonical; `FEATURE-MAP.md` is generated. After changing routes or UI:

```sh
node .opencode/skill/self-verification/scripts/feature-map.mjs check    # drift report, exit 1 on drift
node .opencode/skill/self-verification/scripts/feature-map.mjs sync     # add route stubs, mark stale, re-render
node .opencode/skill/self-verification/scripts/feature-map.mjs render   # regenerate FEATURE-MAP.md
```

`check` validates: code routes ↔ map routes, page files exist, every element `source` exists and contains its `marker`, and every flow `@target` resolves. `sync` never deletes; it marks removed routes `stale` and appends `needsEnrichment` stubs for new ones.

### Extending the map

1. Add the feature (or element/flow) to `feature-map.json`.
2. Set `source` to `path:line` and `marker` to a literal that must exist in that file.
3. Run `check`; fix until in sync.
4. Run the new flow and confirm it passes.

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
- **Evidence:** save the curl output (body + HTTP status) and vitest output into the Linear issue as verification, the same way screenshots back UI claims. A change to worker behavior is not "done" until a real request through workerd returns the expected response.
- Also run `pnpm lint` and `pnpm typecheck` at the repo root — Effect code often fails only at typecheck (e.g. `Context.Service` needs **two** type params: `Context.Service<Name, Interface>()("id")`).

## Layer boundary checks (controller vs service)

The controller/service boundary in `apps/api` is lint-enforced — evidence, not convention:

- `eslint-plugin-boundaries` (`boundaries/dependencies`) — services (`app/services`) must not depend on controllers, middleware, or `@adonisjs/core/http`.
- Custom rules in `apps/api/eslint-rules/boundary.mjs` — `boundary/no-db-transaction-in-controllers`, `boundary/no-http-in-services`, and `boundary/no-http-client-in-services` (outgoing HTTP must go through a port in `app/clients/` + adapter + provider binding, never a direct `axios`/`fetch` import in services).
- When a change touches controllers or services, run `pnpm --filter api lint` and include its output as verification evidence. If lint fails on a boundary rule, **move the code to the right layer** (transaction/multi-write/external coordination → service; HTTP shape/flash/redirects/view models → controller). Never disable or bypass the rule.
- Decision test: "would this logic still make sense if it ran from a console command or the worker instead of HTTP?" If yes → service.

## Gotchas (learned the hard way)

- Adonis Inertia puts **`flash` at the top level** of the page payload, not under `props`.
- `script[data-page="app"]` is **not updated** after client-side Inertia navigation. `expectInertia` therefore reads the `X-Inertia` XHR response body; do not parse the DOM tag for post-navigation flash.
- Vite HMR websocket errors (`WebSocket ... failed`, `WebSocket closed without opened`) and favicon 404s are expected through portless and are filtered. Do not treat them as failures.
- A centered modal covers the middle of a full-screen overlay; click the overlay at a corner `position`.
- The overview page has three states (get-started / first-evaluation / full dashboard); which elements exist depends on tenant data.
- UI changes still require the `design-system` skill and the AGENTS.md screenshot loop. This skill gives evidence; it does not replace design review.
