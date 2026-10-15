# Evaluation setup form

The evaluation setup form: choose coding agents and test areas, set API/SDK/auth/sandbox configuration, optional webhook config, and a scenario, with a live summary reflecting the choices.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.evaluations.new`
- Feature id: `evaluations.new`

## Sub-features

- `agent-selection` Toggle Codex, Claude Code, and OpenCode.
- `area-selection` Toggle Core API integration, SDK usage, Error handling, and Webhooks.
- `webhook-config` Required block that appears only while Webhooks is selected.
- `pinning-config` API version, SDK name/version, auth method, and sandbox URL.
- `scenario` Free-text scenario, max 2000 characters.
- `live-summary` Right-hand summary reflecting the current selections.
- `start-evaluation` Submits the form and queues the evaluation.

## How to get to it (user POV)

- Choose New evaluation in the sidebar, or a Run first evaluation / overview CTA, to reach /dashboard/evaluations/new.
- Toggle agents and test areas, fill the configuration fields, add a scenario, then choose Start evaluation.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 API

- **Toggle webhooks and verify the configuration + summary update.** `evaluations.new.configure` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow configure`.
  - Steps: 1. `goto /dashboard/evaluations/new` · 2. `assertVisible @page` · 3. `assertVisible @webhook-toggle` · 4. `click @area-webhooks` · 5. `assertHidden @webhook-toggle` · 6. `click @area-webhooks` · 7. `assertVisible @webhook-toggle` · 8. `click @agent-claude` · 9. `fill @scenario "Build a CLI that creates a payment and checks status."` · 10. `assertText "Custom scenario provided"` · 11. `screenshot` · 12. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-evaluations.new.configure/`.
- **Start an evaluation and verify it is queued.** `evaluations.new.start` (mutating).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature evaluations.new --flow start --allow-mutating`.
  - Steps: 1. `goto /dashboard/evaluations/new` · 2. `assertVisible @start` · 3. `fill @scenario "Self verify: create a payment and check its status."` · 4. `click @start` · 5. `assertUrl /dashboard/overview` · 6. `expectInertia flash.success` · 7. `wait` · 8. `expectDb sql` · 9. `expectDb sql` · 10. `expectDb sql` · 11. `screenshot` · 12. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-evaluations.new.start/`.

## Gotchas

- Redirects to /dashboard/overview when the tenant has no API; create an API first.
- Webhooks is selected by default, so the first click hides the webhook block; click again to restore it.
- Start evaluation stays disabled until at least one agent and one area are selected, plus a webhook event when Webhooks is on.
- start is mutating and dispatches runs to the Dispatch Worker; with `wrangler dev` down the rows still commit but the page surfaces a dispatch error.
- The scenario field has no label; address it by its `#eval-scenario` id.
- The start flow asserts only the committed queued state (4 runs plus 4 `evaluation.run.queued` outbox rows). The runs then execute in a real Cloudflare Sandbox (Docker required) and settle to a terminal outcome in the worker, which is verified separately against `evaluation_run_results`.

