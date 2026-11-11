# Overview — Get started (no API yet)

First-run onboarding on /dashboard/overview when the tenant has no API: three numbered steps and a CTA that opens the Create API dialog.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.overview`
- Feature id: `overview.get-started`

## Sub-features

- `get-started-render` The three-step explainer with the active first step.
- `create-api-modal` Opens and closes via the CTA, X, Cancel, overlay click, or Escape.
- `create-api-submit` Persists an API and returns to the overview with the apiCreated flash.

## How to get to it (user POV)

- Open /dashboard/overview with a tenant that has zero APIs.
- Choose Add your first API (or the active step-1 link) to open the Create your API dialog.
- Fill Name and Documentation URL and choose Continue to create the API.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has 0 APIs

- **Open the Create API modal and close it with Escape.** `overview.get-started.open-close-escape` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature overview.get-started --flow open-close-escape`.
  - Steps: 1. `goto /dashboard/overview` · 2. `assertVisible @root` · 3. `click @add-first-api` · 4. `assertVisible @modal` · 5. `screenshot` · 6. `press Escape` · 7. `assertHidden @modal` · 8. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-overview.get-started.open-close-escape/`.
- **Open the Create API modal and close it by clicking the overlay.** `overview.get-started.open-close-overlay` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature overview.get-started --flow open-close-overlay`.
  - Steps: 1. `goto /dashboard/overview` · 2. `click @add-first-api` · 3. `assertVisible @modal` · 4. `click @modal-overlay` · 5. `assertHidden @modal` · 6. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-overview.get-started.open-close-overlay/`.
- **Create an API through the modal.** `overview.get-started.create-api` (mutating).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature overview.get-started --flow create-api --allow-mutating`.
  - Steps: 1. `goto /dashboard/overview` · 2. `click @add-first-api` · 3. `fill @modal-name "Self Verify API {{unique}}"` · 4. `fill @modal-docs-url "https://docs.self-verify.example.com"` · 5. `click @modal-submit` · 6. `assertUrl /dashboard/overview` · 7. `assertText "API created successfully"` · 8. `expectInertia flash.apiCreated` · 9. `screenshot` · 10. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-overview.get-started.create-api/`.

## Gotchas

- Renders only when the tenant has 0 APIs; with an API present the overview shows the first-evaluation or full-dashboard state instead.
- The modal overlay sits behind the centered dialog; click the overlay at a corner position, not its center.
- create-api is mutating and needs a fresh tenant with 0 APIs; re-run `verify.mjs auth` if it reports a precondition mismatch.
- On success the URL stays /dashboard/overview: the controller redirects back to the same page, flashes apiCreated, and re-renders as the first-evaluation state with the success banner. Assert the flash via `flash.apiCreated` (top-level, not under props), not the URL alone.
