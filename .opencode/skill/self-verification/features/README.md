# API Agent Inspector verification map

Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

Read `../SKILL.md` first for launch, doctor, driving, evidence, and cleanup. Each feature page below has four sections: Sub-features, How to get to it (user POV), Driving it with self-verification, and Gotchas.

## Baseline preconditions

- Launch with `pnpm --filter api dev:portless` and confirm readiness with `node .opencode/skill/self-verification/scripts/verify.mjs doctor`.
- Port 3333 is reserved for the user's dev server: never bind to it or kill its process.
- Run `verify.mjs auth` once to save a session for authenticated flows; re-run it to reset a tenant whose data preconditions drifted.

## Features

- [Dashboard shell and sidebar navigation](./shell-sidebar.md) — The persistent dashboard shell wraps every authenticated page: a left sidebar (navigation, workspace switcher, New evaluation CTA) and a top bar (hamburger, sync label, search field, notifications bell).
- [Self-signup](./auth-signup.md) — Self-signup creates a brand-new tenant and user in one submission and starts a session, landing on the home page.
- [Login](./auth-login.md) — Login authenticates an existing user from stored credentials and starts a session.
- [Overview — Get started (no API yet)](./overview-get-started.md) — First-run onboarding on /dashboard/overview when the tenant has no API: three numbered steps and a CTA that opens the Create API dialog.
- [Overview — First evaluation (API, no evaluations)](./overview-first-evaluation.md) — The overview state shown when the tenant has an API but no evaluations: a success banner plus the connected-API card and a Run first evaluation CTA.
- [Overview — Full dashboard (evaluations exist)](./overview-dashboard.md) — The full overview when evaluations exist: KPI cards, a 30-day readiness trend chart, a monitored-APIs table, an issues list, and a recent-evaluations table.
- [API connection (sandbox URL and authentication headers)](./apis-connection.md) — APIs list and per-API workspace. The API connection tab stores an encrypted header set per API and shows names and the derived host only. Saving replaces the whole header set and creates a new immutable version; evaluations pin the version they were created with. Evaluations inject each header only toward the sandbox host over HTTPS, through the egress gateway.
- [Evaluation setup form](./evaluations-new.md) — The evaluation setup form selects tenant-owned, verified agent profiles and test areas, sets API/SDK/auth/sandbox configuration, and shows a live summary.
- [Agent profiles](./agents-page.md) — The Agents tab lists tenant-owned profiles with harness, provider/model, default selection, key suffix, readiness, and recent use. Create and edit screens verify provider keys before storing them encrypted; API keys are never returned to the browser or copied into evaluation snapshots.
- [Programmatic evaluation API](./api-v1-evaluations.md) — Programmatic evaluation creation: POST /api/v1/evaluations creates an evaluation for the current tenant, dispatches it, and returns 202 with the serialized evaluation and runs.
- [Evaluations — list and API map](./evaluations-index.md) — Evaluations screen: header with New evaluation, summary line, API filter dropdown, a map canvas (API tiles when the filter is All, a flow map for one API), status tabs, and the evaluations table with a run strip.
