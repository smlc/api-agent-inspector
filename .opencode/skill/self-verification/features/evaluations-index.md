# Evaluations — list and API map

Evaluations screen: header with New evaluation, summary line, API filter dropdown, a map canvas (API tiles when the filter is All, a flow map for one API), status tabs, and the evaluations table with a run strip.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.evaluations.index`
- Feature id: `evaluations.index`

## Sub-features

- `api-filter` Single-select API dropdown with a search box and counts. Selection is stored in the URL hash (api, tab, open).
- `map` API tiles for All; a flow map for one API with evaluation nodes and, for the newest completed evaluation, one agent card per agent.
- `status-tabs` All / Running / Completed / Failed. Counts follow the API filter.
- `evaluations-table` One row per evaluation: time and public ID, API, status, score, run strip, and start time.

## How to get to it (user POV)

- Open the Evaluations page from /dashboard/evaluations.
- Click an API tile, or open the API filter and pick an API, to see its flow map.
- Use the status tabs to narrow the table.
- Click a recent evaluation on the overview to land here filtered to that evaluation's API.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 API

- **Render the evaluations list.** `evaluations.index.render` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.index --flow render`.
  - Steps: 1. `goto /dashboard/evaluations` · 2. `assertVisible @table` · 3. `assertText "Evaluations"` · 4. `screenshot` · 5. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-evaluations.index.render/`.

## Gotchas

- Score is not stored yet; every score renders as a dash.
- Only the newest completed evaluation per API is expanded into agent cards on the map.
- The list is capped at 50 evaluations and has no pagination.
- Run strip colours come from the latest attempt result: a graded partial is amber, a graded fail or timeout is red; queued and running runs show hollow or blue dots until results exist.
- The page polls with an Inertia partial reload every 5 seconds while any evaluation is active.
- The sidebar Evaluations link points at this page; the URL hash carries the API filter.
- Cancelled evaluations have no status tab; they appear only under All.
