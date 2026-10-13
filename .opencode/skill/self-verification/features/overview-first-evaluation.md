# Overview — First evaluation (API, no evaluations)

The overview state shown when the tenant has an API but no evaluations: a success banner plus the connected-API card and a Run first evaluation CTA.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.overview`
- Feature id: `overview.first-evaluation`

## Sub-features

- `first-eval-banner` Flash-driven 'API created successfully' banner, dismissible.
- `api-card` Connected API name and docs URL with a Connected badge.
- `run-first-cta` Links to the evaluation setup form.

## How to get to it (user POV)

- Create an API for a tenant with no evaluations; the overview then shows this state.
- Choose Run first evaluation to open the evaluation setup form.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 API
- tenant has 0 evaluations

- **Render the first-evaluation state.** `overview.first-evaluation.render` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature overview.first-evaluation --flow render`.
  - Steps: 1. `goto /dashboard/overview` · 2. `assertVisible @api-card` · 3. `assertVisible @run-first` · 4. `screenshot` · 5. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-overview.first-evaluation.render/`.

## Gotchas

- Renders only with >= 1 API and 0 evaluations; create an API (not an evaluation) first.
- The banner appears only when the apiCreated flash is present and dismisses on click (client state only).
- The API card shows the most recent API and the docs URL entered when it was created.

