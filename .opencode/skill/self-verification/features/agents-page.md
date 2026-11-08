# Agent profiles

The Agents tab lists tenant-owned profiles with harness, provider/model, default selection, key suffix, readiness, and recent use. Create and edit screens verify provider keys before storing them encrypted; API keys are never returned to the browser or copied into evaluation snapshots.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.agents`
- Feature id: `agents.page`

## Sub-features

- `profile-library` List profiles with default, connection status, key suffix, and recent use.
- `model-catalog` Latest flagship model strip per provider with Live/Curated provenance, refresh, and stale labels from OpenRouter discovery.
- `profile-setup` Create or edit harness/provider/model settings and verify the provider key.
- `profile-credential` Store provider keys encrypted in Neon and expose only an opaque reference to evaluation runs.
- `evaluation-selection` Select one reusable profile per harness; capture model settings and opaque credential refs in the evaluation snapshot.

## How to get to it (user POV)

- Open Agents from the dashboard sidebar or visit /dashboard/agents.
- Choose Add agent, select a harness and provider/model, enter your provider API key, test the connection, and save the profile.
- Choose a saved profile as default or select it in the evaluation setup form.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- agent profile migrations applied

- **Render agent profiles.** `agents.page.render` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature agents.page --flow render`.
  - Steps: 1. `goto /dashboard/agents` · 2. `assertVisible @page` · 3. `assertText "Agents"` · 4. `expectInertia component` · 5. `screenshot` · 6. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-agents.page.render/`.
- **Open the profile setup form.** `agents.page.open-setup` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature agents.page --flow open-setup`.
  - Steps: 1. `goto /dashboard/agents/new` · 2. `assertVisible @profile-form` · 3. `assertVisible @provider-key` · 4. `screenshot` · 5. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-agents.page.open-setup/`.
- **Render the profile library on mobile.** `agents.page.mobile-render` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature agents.page --flow mobile-render`.
  - Steps: 1. `goto /dashboard/agents` · 2. `setViewport` · 3. `assertVisible @page` · 4. `screenshot` · 5. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-agents.page.mobile-render/`.
- **Show latest flagship models per provider.** `agents.page.catalog-strip` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature agents.page --flow catalog-strip`.
  - Steps: 1. `goto /dashboard/agents` · 2. `assertVisible @catalog-strip` · 3. `assertText "Latest flagship models"` · 4. `expectInertia props.catalogByProvider.openai.models.0.id` · 5. `screenshot` · 6. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-agents.page.catalog-strip/`.
- **Open model dropdown, show all, and refresh.** `agents.page.model-dropdown-refresh` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature agents.page --flow model-dropdown-refresh`.
  - Steps: 1. `goto /dashboard/agents/new` · 2. `assertVisible @model-select` · 3. `expectInertia props.catalogByProvider.openai.models.0.id` · 4. `click @show-all` · 5. `assertText "flagship"` · 6. `click @catalog-refresh` · 7. `wait` · 8. `screenshot` · 9. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-agents.page.model-dropdown-refresh/`.

## Gotchas

- Creating or replacing a provider key makes a live request to that provider; a mocked OutboundHttpClient is used in Japa tests.
- Profile writes require AGENT_CREDENTIAL_ENCRYPTION_KEY in the API environment; the same key must be configured as an Evaluation Worker secret for profile-backed runs.
- Raw keys are never included in page props, evaluation snapshots, logs, or sandbox files. The Worker resolves the opaque credential reference and injects the key through the egress gateway.
- An agent profile cannot be removed or have its key replaced while a non-terminal evaluation references it.
- Codex is the only harness currently backed by a real Worker adapter. Claude Code and OpenCode profiles may be configured, but are marked as coming soon and cannot be selected for evaluations yet.
