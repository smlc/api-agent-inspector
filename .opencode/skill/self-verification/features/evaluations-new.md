# Evaluation setup form

The evaluation setup form selects tenant-owned, verified agent profiles and test areas, sets API/SDK/auth/sandbox configuration, and shows a live summary.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.evaluations.new`
- Feature id: `evaluations.new`

## Sub-features

- `agent-selection` Toggle saved profiles; at most one profile per harness can run in an evaluation.
- `area-selection` Toggle Core API integration, SDK usage, Error handling, and Webhooks.
- `webhook-config` Required block that appears only while Webhooks is selected.
- `pinning-config` API version, SDK name/version, auth method, and the read-only sandbox host from the API's saved connection.
- `scenario` Free-text scenario, max 2000 characters.
- `live-summary` Right-hand summary reflecting the current selections.
- `start-evaluation` Submits the form and queues the evaluation.

## How to get to it (user POV)

- Choose New evaluation in the sidebar, or a Run first evaluation / overview CTA, to reach /dashboard/evaluations/new.
- Choose one or more saved profiles, toggle test areas, fill the API configuration, add a scenario, then choose Start evaluation.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 API
- tenant has >= 1 ready agent profile

- **Toggle webhooks and verify the configuration + summary update.** `evaluations.new.configure` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow configure`.
  - Steps: 1. `goto /dashboard/evaluations/new` · 2. `assertVisible @page` · 3. `assertVisible @webhook-toggle` · 4. `click @area-webhooks` · 5. `assertHidden @webhook-toggle` · 6. `click @area-webhooks` · 7. `assertVisible @webhook-toggle` · 8. `click @agent-profile` · 9. `fill @scenario "Build a CLI that creates a payment and checks status."` · 10. `assertText "Custom scenario provided"` · 11. `screenshot` · 12. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-evaluations.new.configure/`.
- **Setup page reports an API without a saved connection and blocks Start.** `evaluations.new.refuse-without-connection` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow refuse-without-connection`.
  - Steps: 1. `goto /dashboard/evaluations/new` · 2. `assertVisible @sandbox-url` · 3. `assertText "This API is not connected."` · 4. `screenshot` · 5. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-evaluations.new.refuse-without-connection/`.
- **Start an evaluation and verify it is queued.** `evaluations.new.start` (mutating).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow start --allow-mutating`.
  - Steps: 1. `goto /dashboard/evaluations/new` · 2. `assertVisible @start` · 3. `fill @scenario "Self verify: create a payment and check its status."` · 4. `click @start` · 5. `assertUrl /dashboard/overview` · 6. `expectInertia flash.success` · 7. `wait` · 8. `expectDb sql` · 9. `expectDb sql` · 10. `expectDb sql` · 11. `screenshot` · 12. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-evaluations.new.start/`.

## Gotchas

- Redirects to /dashboard/overview when the tenant has no API; create an API first.
- Webhooks is selected by default, so the first click hides the webhook block; click again to restore it.
- Start evaluation stays disabled until at least one ready profile and one area are selected, plus a webhook event when Webhooks is on.
- Start evaluation also stays disabled until the API has a saved connection. The sandbox field is read-only and shows the connection's host; the request no longer sends a sandbox URL.
- A tenant without a ready agent profile can open evaluation setup but cannot start a run; connect a profile from Agents first.
- start is mutating and dispatches runs to the Dispatch Worker; with `wrangler dev` down the rows still commit but the page surfaces a dispatch error.
- The scenario field has no label; address it by its `#eval-scenario` id.
- The start flow asserts only the committed queued state (4 runs plus 4 `evaluation.run.queued` outbox rows). The runs then execute in a real Cloudflare Sandbox (Docker required) and settle to a terminal outcome in the worker, which is verified separately against `evaluation_run_results`.
