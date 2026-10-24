# Overview — Full dashboard (evaluations exist)

The full overview when evaluations exist: KPI cards, a 30-day readiness trend chart, a monitored-APIs table, an issues list, and a recent-evaluations table.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.overview`
- Feature id: `overview.dashboard`

## Sub-features

- `kpi-cards` Three headline KPI cards. Evaluations and APIs monitored are real persisted counts; agent readiness is static mock data.
- `readiness-chart` 30-day readiness trend rendered as an inline SVG.
- `monitored-apis` Monitored APIs table (static mock data).
- `issues-to-fix` Issues list (static mock data).
- `recent-evaluations` Recent evaluations table (real persisted data).

## How to get to it (user POV)

- Open /dashboard/overview with a tenant that has at least one evaluation.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 evaluation

- **Render the full dashboard.** `overview.dashboard.render` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature overview.dashboard --flow render`.
  - Steps: 1. `goto /dashboard/overview` · 2. `assertVisible @chart` · 3. `assertText "Recent evaluations"` · 4. `expectDb sql` · 5. `screenshot` · 6. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-overview.dashboard.render/`.

## Gotchas

- Requires at least one evaluation; otherwise the overview shows the get-started or first-evaluation state.
- The agent readiness KPI, readiness chart, monitored-APIs table and issues list are static mock data — do not assert them against database values.
- The Evaluations and APIs monitored KPIs (value, sub-text, trend, badge) and the recent-evaluations table reflect real tenant-scoped data.
- The chart is an inline SVG exposed as an img with an accessible name; assert it by role/name, not by pixels.

