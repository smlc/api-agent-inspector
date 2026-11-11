# API connection (sandbox URL and authentication headers)

APIs list and per-API workspace. The API connection tab stores an encrypted header set per API and shows names and the derived host only. Saving replaces the whole header set and creates a new immutable version; evaluations pin the version they were created with. Evaluations inject each header only toward the sandbox host over HTTPS, through the egress gateway.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.apis.connection`
- Feature id: `apis.connection`

## Sub-features

- `apis-list` Lists the tenant APIs with a Connected, Not connected, or Needs https re-save state.
- `headers` Add, remove, and reveal masked header rows; presets fill the first row, Basic auth builds the Authorization value.
- `validation` Blocks save for reserved, duplicate, empty, or malformed header names and values, and for non-HTTPS sandbox URLs.
- `storage` When AGENT_CREDENTIAL_ENCRYPTION_KEY is missing, the page warns and saving is disabled.

## How to get to it (user POV)

- Open APIs in the sidebar, then choose an API.
- Choose the API connection tab, enter the sandbox URL and each header name and value, then choose Save connection.
- Saving again replaces every header, so every value must be re-entered.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 API without a saved connection (run overview.get-started create-api first)
- AGENT_CREDENTIAL_ENCRYPTION_KEY set for the server under test

- **Reject a plain-http sandbox URL without saving.** `apis.connection.insecure-url` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature apis.connection --flow insecure-url`.
  - Steps: 1. `goto /dashboard/apis` · 2. `click @unconnected-item` · 3. `click @connection-tab` · 4. `fill @sandbox-url "http://sandbox.example.test"` · 5. `assertText "Enter a full https URL without a username or password."` · 6. `assertVisible @save` · 7. `expectDb sql` · 8. `screenshot` · 9. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-apis.connection.insecure-url/`.
- **Save a connection and verify the row and the rendered state.** `apis.connection.save` (mutating).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature apis.connection --flow save --allow-mutating`.
  - Steps: 1. `goto /dashboard/apis` · 2. `assertVisible @page` · 3. `click @unconnected-item` · 4. `click @connection-tab` · 5. `fill @sandbox-url "https://sandbox.example.test"` · 6. `fill @header-name-0 "Authorization"` · 7. `fill @header-value-0 "Bearer demo_only_not_a_real_key"` · 8. `click @add-header` · 9. `fill #api-header-name-1 "X-Workspace-Id"` · 10. `fill #api-header-value-1 "demo-workspace"` · 11. `click @save` · 12. `assertText "API connection saved"` · 13. `expectDb sql` · 14. `screenshot` · 15. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-apis.connection.save/`.
- **Reject reserved and duplicate header names without saving.** `apis.connection.validation` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature apis.connection --flow validation`.
  - Steps: 1. `goto /dashboard/apis` · 2. `click @api-item` · 3. `click @connection-tab` · 4. `fill @header-name-0 "Host"` · 5. `fill @header-value-0 "demo"` · 6. `assertText "This header is reserved for the gateway."` · 7. `assertVisible @save` · 8. `screenshot` · 9. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-apis.connection.validation/`.

## Gotchas

- Saving replaces every header; values are never shown after saving, so re-enter each one.
- Requires AGENT_CREDENTIAL_ENCRYPTION_KEY in the API environment; without it saving is disabled and the page shows a warning.
- Evaluations take the sandbox URL and headers from this connection at run time. A run is refused before its sandbox exists when the connection is missing or revoked.
- Revocation has no button yet. DELETE /dashboard/apis/:id/connection revokes it; saving again restores access with a new version, while evaluations created before the revoke stay refused.
- Adonis merges request headers into validator input as `headers`, so the body field is named `connectionHeaders`.
- Use fake credentials when driving this flow; the sandbox URL must be HTTPS without a username or password.
- The save flow targets an API without a connection, so it can only run once per API; re-run create-api to get a fresh one.
