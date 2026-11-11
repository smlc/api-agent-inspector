# Feature Map

> AUTO-GENERATED from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand.

Canonical map: `feature-map.json` · routes: 24 · features: 11

## Routes

| Route | Methods | Path | Page | Auth | Intent |
| --- | --- | --- | --- | --- | --- |
| `home` | GET | `/` | `apps/api/inertia/pages/home.tsx` | no | Default AdonisJS starter landing page (hero + docs cards). Not product UI yet. |
| `dashboard.redirect` | GET | `/dashboard` | — | no | Redirects to /dashboard/overview. |
| `signup` | GET, POST | `/signup` | `apps/api/inertia/pages/auth/signup.tsx` | no | Create a tenant + user, then log in. POST redirects to / (home). |
| `login` | GET, POST | `/login` | `apps/api/inertia/pages/auth/login.tsx` | no | Authenticate an existing user. POST redirects to / (home). |
| `logout` | POST | `/logout` | — | yes | Log out the web session. No UI trigger exists yet (sidebar user button is inert). |
| `dashboard.overview` | GET | `/dashboard/overview` | `apps/api/inertia/pages/dashboard/overview.tsx` | yes | Primary dashboard. Renders one of three states: Get started (no API), First evaluation (API, no evaluations), or the full overview (evaluations exist). |
| `dashboard.apis.store` | POST | `/dashboard/apis` | — | yes | Create an API for the current tenant. Flashes `apiCreated` and redirects to /dashboard/overview. |
| `dashboard.apis.index` | GET | `/dashboard/apis` | `apps/api/inertia/pages/dashboard/apis/index.tsx` | yes | APIs list: every tenant API with its sandbox connection status. Links to each API overview. |
| `dashboard.apis.show` | GET | `/dashboard/apis/:id` | `apps/api/inertia/pages/dashboard/apis/show.tsx` | yes | API overview tab: details, docs URL, and connection summary. 404 for another tenant API. |
| `dashboard.apis.connection` | GET | `/dashboard/apis/:id/connection` | `apps/api/inertia/pages/dashboard/apis/connection.tsx` | yes | API connection tab: sandbox URL and authentication headers. Saved values are never rendered back; only header names and host are shown. |
| `dashboard.apis.connection.update` | PUT | `/dashboard/apis/:id/connection` | — | yes | Replace the API connection (sandbox URL and every header). Values are encrypted with AGENT_CREDENTIAL_ENCRYPTION_KEY; flashes success or inputErrorsBag keyed by connectionHeaders.N.name/value. |
| `dashboard.apis.connection.destroy` | DELETE | `/dashboard/apis/:id/connection` | — | yes | Revoke the API connection. Evaluations that have not started, or that pin a version saved before the revoke, fail or are refused. Flashes success and redirects to the connection tab. |
| `dashboard.evaluations.store` | POST | `/dashboard/evaluations` | — | yes | Create an evaluation from the setup form. Flashes `success` = 'Evaluation queued' and redirects to /dashboard/overview. |
| `dashboard.evaluations.index` | GET | `/dashboard/evaluations` | `apps/api/inertia/pages/dashboard/evaluations/index.tsx` | yes | Evaluations list and API map: API filter (hash state), status tabs, evaluation table with run strip. Polls while runs are active. |
| `dashboard.evaluations.new` | GET | `/dashboard/evaluations/new` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx` | yes | Evaluation setup form: choose agents, test areas, configuration, and scenario. Redirects to overview if the tenant has no API. |
| `api.v1.evaluations.store` | POST | `/api/v1/evaluations` | — | yes | Programmatic evaluation creation for the current tenant. Returns 202 after the Dispatch Worker accepts the dispatch, with serialized evaluation + runs; 422 with field errors; 502 when the Dispatch Worker is unreachable. |
| `dashboard.agents` | GET, POST | `/dashboard/agents` | `apps/api/inertia/pages/dashboard/agents/index.tsx` | yes | List the current tenant's saved agent profiles and their connection readiness; POST creates a profile after provider verification. |
| `dashboard.agents.models` | GET | `/dashboard/agents/models` | — | yes | Return the latest flagship catalog per provider from OpenRouter discovery with a 10-minute global cache. No key is accepted or returned. |
| `dashboard.agents.new` | GET | `/dashboard/agents/new` | `apps/api/inertia/pages/dashboard/agents/form.tsx` | yes | Create a reusable agent profile by selecting a harness/provider/model, entering an API key, and verifying the provider connection. |
| `dashboard.agents.test.connection` | POST | `/dashboard/agents/test-connection` | — | yes | Validate a provider API key without persisting or returning it. |
| `dashboard.agents.id.test.connection` | POST | `/dashboard/agents/:id/test-connection` | — | yes | Re-verify a saved profile's provider connection without returning its API key. |
| `dashboard.agents.id.edit` | GET | `/dashboard/agents/:id/edit` | `apps/api/inertia/pages/dashboard/agents/form.tsx` | yes | Edit a tenant-owned agent profile; the saved API key is never loaded into page props. |
| `dashboard.agents.id` | PUT, DELETE | `/dashboard/agents/:id` | — | yes | Update or remove a tenant-owned profile; active evaluations prevent credential deletion. |
| `dashboard.agents.id.default` | POST | `/dashboard/agents/:id/default` | — | yes | Set a tenant-owned agent profile as the default for new evaluations. |

## Features

### Dashboard shell and sidebar navigation (`shell.sidebar`)

- Route: `dashboard.overview`
- Intent: Persistent dashboard chrome: sidebar nav, responsive hamburger menu, workspace switcher, New evaluation CTA, topbar search and notifications.
- Verification page: `features/shell-sidebar.md`
- Preconditions: authenticated
- Entry: `.app-shell`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `sidebar` | `.sidebar` | `apps/api/inertia/layouts/dashboard.tsx:226` | yes | Left navigation; gets `sidebar--open` on small viewports. |
| `nav-open` | `.topbar-menu-btn` | `apps/api/inertia/layouts/dashboard.tsx:286` | yes | Hamburger button shown at narrow widths. |
| `nav-close` | `.overlay` | `apps/api/inertia/layouts/dashboard.tsx:221` | yes | Overlay shown while the mobile sidebar is open. |
| `new-evaluation-cta` | `.sidebar-cta a` | `apps/api/inertia/layouts/dashboard.tsx:244` | yes | Primary sidebar CTA linking to the evaluation setup page. |
| `nav-item-overview` | `.sidebar-nav-item` | `apps/api/inertia/layouts/dashboard.tsx:195` | no | Nav items are inert anchors (href="#", preventDefault). Counts are hardcoded. |
| `search` | `.search-field input` | `apps/api/inertia/layouts/dashboard.tsx:297` | yes | Topbar search input. Not wired to behavior yet. |
| `notifications` | `.icon-btn` | `apps/api/inertia/layouts/dashboard.tsx:299` | yes | Bell button with an unread dot. Not wired to behavior yet. |

**Flows**

- `shell.sidebar.responsive-nav` — Open the mobile sidebar and dismiss it (read-only)
  1. `goto` path=/dashboard/overview
  2. `setViewport`
  3. `assertVisible` target=@nav-open
  4. `click` target=@nav-open
  5. `assertVisible` target=@sidebar state=open
  6. `screenshot`
  7. `click` target=@nav-close position={"x":460,"y":450}
  8. `assertHidden` target=@nav-close
  9. `expectNoConsoleErrors`

### Self-signup (`auth.signup`)

- Route: `signup`
- Intent: Create a new tenant and user, then establish a session. Redirects to home on success.
- Verification page: `features/auth-signup.md`
- Preconditions: unauthenticated
- Entry: `.form-container`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `heading` | `.form-container h1` | `apps/api/inertia/pages/auth/signup.tsx:5` | yes | Page heading. |
| `org` | `#organizationName` | `apps/api/inertia/pages/auth/signup.tsx:18` | yes | Organization (tenant) name. 2-120 chars. |
| `full-name` | `#fullName` | `apps/api/inertia/pages/auth/signup.tsx:29` | yes | Optional full name. |
| `email` | `#email` | `apps/api/inertia/pages/auth/signup.tsx:40` | yes | Unique email address. |
| `password` | `#password` | `apps/api/inertia/pages/auth/signup.tsx:52` | yes | Password, 8-32 chars. |
| `password-confirmation` | `#passwordConfirmation` | `apps/api/inertia/pages/auth/signup.tsx:64` | yes | Must match password. |
| `submit` | `button[type="submit"]` | `apps/api/inertia/pages/auth/signup.tsx:75` | yes | Submits the signup form. |

**Flows**

- `auth.signup.signup` — Create a fresh tenant and user, then land on the dashboard (mutating)
  1. `goto` path=/signup
  2. `assertVisible` target=@heading
  3. `fill` target=@org value="Self Verify {{unique}}"
  4. `fill` target=@full-name value="Self Verify Agent"
  5. `fill` target=@email value="self-verify+{{unique}}@example.com"
  6. `fill` target=@password value="verify-pass-123"
  7. `fill` target=@password-confirmation value="verify-pass-123"
  8. `click` target=@submit
  9. `assertText` text="It works"
  10. `screenshot`
  11. `expectNoConsoleErrors`

### Login (`auth.login`)

- Route: `login`
- Intent: Authenticate an existing user. Redirects to /dashboard/overview on success.
- Verification page: `features/auth-login.md`
- Preconditions: unauthenticated; existing user credentials
- Entry: `.form-container`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `email` | `#email` | `apps/api/inertia/pages/auth/login.tsx:20` | yes | Account email. |
| `password` | `#password` | `apps/api/inertia/pages/auth/login.tsx:32` | yes | Account password. |
| `submit` | `button[type="submit"]` | `apps/api/inertia/pages/auth/login.tsx:39` | yes | Submits the login form. |

**Flows**

- `auth.login.login` — Log in with credentials from SELF_VERIFY_EMAIL / SELF_VERIFY_PASSWORD (read-only, credentials)
  1. `goto` path=/login
  2. `fill` target=@email value="{{env:SELF_VERIFY_EMAIL}}"
  3. `fill` target=@password value="{{env:SELF_VERIFY_PASSWORD}}"
  4. `click` target=@submit
  5. `assertUrl` path=/dashboard/overview
  6. `expectNoConsoleErrors`

### Overview — Get started (no API yet) (`overview.get-started`)

- Route: `dashboard.overview`
- Intent: First-run onboarding shown when the tenant has no API. Explains the 3 steps and opens the Create API modal.
- Verification page: `features/overview-get-started.md`
- Preconditions: authenticated; tenant has 0 APIs
- Entry: `.get-started`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `root` | `.get-started` | `apps/api/inertia/pages/dashboard/overview.tsx:297` | yes | Get started container. |
| `title` | `.get-started-title` | `apps/api/inertia/pages/dashboard/overview.tsx:299` | yes | Heading 'Get started'. |
| `step-add-api` | `.step-title--link` | `apps/api/inertia/pages/dashboard/overview.tsx:321` | no | Active step 1 link; opens the Create API modal. |
| `add-first-api` | `.get-started-cta` | `apps/api/inertia/pages/dashboard/overview.tsx:337` | no | Primary CTA; opens the Create API modal. |
| `modal` | `.modal` | `apps/api/inertia/pages/dashboard/overview.tsx:452` | yes | Create API dialog. |
| `modal-overlay` | `.modal-overlay` | `apps/api/inertia/pages/dashboard/overview.tsx:451` | yes | Click outside to close the dialog. |
| `modal-close` | `.modal-close` | `apps/api/inertia/pages/dashboard/overview.tsx:460` | yes | X button in the dialog header. |
| `modal-name` | `#create-api-name` | `apps/api/inertia/pages/dashboard/overview.tsx:471` | yes | API name. |
| `modal-docs-url` | `#create-api-docs-url` | `apps/api/inertia/pages/dashboard/overview.tsx:485` | yes | API documentation URL. |
| `modal-cancel` | `.modal-actions .btn-outline` | `apps/api/inertia/pages/dashboard/overview.tsx:499` | yes | Cancel and close. |
| `modal-submit` | `.modal-actions .btn-primary` | `apps/api/inertia/pages/dashboard/overview.tsx:502` | yes | Submit the API form. |

**Shortcuts**

- `Escape` — Closes the dialog (Create API modal is open) — `apps/api/inertia/pages/dashboard/overview.tsx:440`

**Flows**

- `overview.get-started.open-close-escape` — Open the Create API modal and close it with Escape (read-only)
  1. `goto` path=/dashboard/overview
  2. `assertVisible` target=@root
  3. `click` target=@add-first-api
  4. `assertVisible` target=@modal
  5. `screenshot`
  6. `press` keys=Escape
  7. `assertHidden` target=@modal
  8. `expectNoConsoleErrors`
- `overview.get-started.open-close-overlay` — Open the Create API modal and close it by clicking the overlay (read-only)
  1. `goto` path=/dashboard/overview
  2. `click` target=@add-first-api
  3. `assertVisible` target=@modal
  4. `click` target=@modal-overlay position={"x":12,"y":12}
  5. `assertHidden` target=@modal
  6. `expectNoConsoleErrors`
- `overview.get-started.create-api` — Create an API through the modal (mutating)
  1. `goto` path=/dashboard/overview
  2. `click` target=@add-first-api
  3. `fill` target=@modal-name value="Self Verify API {{unique}}"
  4. `fill` target=@modal-docs-url value="https://docs.self-verify.example.com"
  5. `click` target=@modal-submit
  6. `assertUrl` path=/dashboard/overview
  7. `assertText` text="API created successfully"
  8. `expectInertia` path=flash.apiCreated
  9. `screenshot`
  10. `expectNoConsoleErrors`

### Overview — First evaluation (API, no evaluations) (`overview.first-evaluation`)

- Route: `dashboard.overview`
- Intent: Shown when the tenant has an API but no evaluations. Confirms the API is connected and links to run the first evaluation.
- Verification page: `features/overview-first-evaluation.md`
- Preconditions: authenticated; tenant has >= 1 API; tenant has 0 evaluations
- Entry: `.first-eval`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `banner` | `.first-eval-banner` | `apps/api/inertia/pages/dashboard/overview.tsx:360` | yes | Success banner driven by flash `apiCreated`. |
| `banner-dismiss` | `.first-eval-banner-close` | `apps/api/inertia/pages/dashboard/overview.tsx:368` | yes | Dismisses the banner (client state only). |
| `api-card` | `.first-eval-card` | `apps/api/inertia/pages/dashboard/overview.tsx:382` | yes | Connected API card. |
| `run-first` | `.first-eval-cta` | `apps/api/inertia/pages/dashboard/overview.tsx:401` | no | Links to the evaluation setup page. |

**Flows**

- `overview.first-evaluation.render` — Render the first-evaluation state (read-only)
  1. `goto` path=/dashboard/overview
  2. `assertVisible` target=@api-card
  3. `assertVisible` target=@run-first
  4. `screenshot`
  5. `expectNoConsoleErrors`

### Overview — Full dashboard (evaluations exist) (`overview.dashboard`)

- Route: `dashboard.overview`
- Intent: Full overview with KPI cards, readiness trend chart, monitored APIs table, issues to fix, and recent evaluations table.
- Verification page: `features/overview-dashboard.md`
- Preconditions: authenticated; tenant has >= 1 evaluation
- Entry: `.page-sections`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `kpi-grid` | `.kpi-grid` | `apps/api/inertia/pages/dashboard/overview.tsx:540` | yes | Three KPI cards. |
| `chart` | `.chart-svg` | `apps/api/inertia/pages/dashboard/overview.tsx:200` | yes | Readiness trend line chart (SVG). |
| `apis-table` | `.split-grid .card` | `apps/api/inertia/pages/dashboard/overview.tsx:589` | no | Monitored APIs table. Data is currently hardcoded static mock data. |
| `issues` | `.issue-list` | `apps/api/inertia/pages/dashboard/overview.tsx:653` | yes | Issues to fix list. Static mock data. |
| `recent-evaluations` | `.page-sections > .card:last-of-type` | `apps/api/inertia/pages/dashboard/overview.tsx:681` | no | Recent evaluations table driven by real data. |

**Flows**

- `overview.dashboard.render` — Render the full dashboard (read-only)
  1. `goto` path=/dashboard/overview
  2. `assertVisible` target=@chart
  3. `assertText` text="Recent evaluations"
  4. `expectDb`
  5. `screenshot`
  6. `expectNoConsoleErrors`

### API connection (sandbox URL and authentication headers) (`apis.connection`)

- Route: `dashboard.apis.connection`
- Intent: Configure each API once: a sandbox URL and the auth headers evaluations of that API will use. Values are encrypted and never displayed again.
- Verification page: `features/apis-connection.md`
- Preconditions: authenticated; tenant has >= 1 API without a saved connection (run overview.get-started create-api first); AGENT_CREDENTIAL_ENCRYPTION_KEY set for the server under test
- Entry: `.apis-page`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `page` | `.apis-page` | `apps/api/inertia/pages/dashboard/apis/index.tsx` | yes | APIs page root. |
| `api-item` | `.apis-list-item` | `apps/api/inertia/pages/dashboard/apis/index.tsx` | yes | An API row in the APIs list. |
| `unconnected-item` | `.apis-list-item:has-text("Not connected")` | `apps/api/inertia/pages/dashboard/apis/index.tsx` | yes | First APIs list row that has no saved connection. |
| `connection-tab` | role=link name=API connection | `apps/api/inertia/components/api_workspace_header.tsx` | yes | API connection tab link. |
| `sandbox-url` | `#api-sandbox-url` | `apps/api/inertia/components/api_connection_form.tsx` | yes | Sandbox URL input. |
| `preset` | `#api-preset` | `apps/api/inertia/components/api_connection_form.tsx` | yes | Header preset selector. |
| `header-name-0` | `#api-header-name-0` | `apps/api/inertia/components/api_connection_form.tsx` | yes | First header name. |
| `header-value-0` | `#api-header-value-0` | `apps/api/inertia/components/api_connection_form.tsx` | yes | First header value (masked by default). |
| `add-header` | role=button name=Add header | `apps/api/inertia/components/api_connection_form.tsx` | yes | Add a header row. |
| `save` | role=button name=Save connection | `apps/api/inertia/components/api_connection_form.tsx` | yes | Save the API connection. Disabled until storage is ready and every row and URL is valid. |
| `route-summary` | `.apis-route` | `apps/api/inertia/components/api_connection_route.tsx` | yes | Route explanation aside showing the derived host. |
| `connection-page` | `.apis-connection-layout` | `apps/api/inertia/components/api_connection_form.tsx` | yes | Connection form container. |

**Flows**

- `apis.connection.insecure-url` — Reject a plain-http sandbox URL without saving (read-only)
  1. `goto` path=/dashboard/apis
  2. `click` target=@unconnected-item
  3. `click` target=@connection-tab
  4. `fill` target=@sandbox-url value="http://sandbox.example.test"
  5. `assertText` text="Enter a full https URL without a username or password."
  6. `assertVisible` target=@save
  7. `expectDb`
  8. `screenshot`
  9. `expectNoConsoleErrors`
- `apis.connection.save` — Save a connection and verify the row and the rendered state (mutating)
  1. `goto` path=/dashboard/apis
  2. `assertVisible` target=@page
  3. `click` target=@unconnected-item
  4. `click` target=@connection-tab
  5. `fill` target=@sandbox-url value="https://sandbox.example.test"
  6. `fill` target=@header-name-0 value="Authorization"
  7. `fill` target=@header-value-0 value="Bearer demo_only_not_a_real_key"
  8. `click` target=@add-header
  9. `fill` target=#api-header-name-1 value="X-Workspace-Id"
  10. `fill` target=#api-header-value-1 value="demo-workspace"
  11. `click` target=@save
  12. `assertText` text="API connection saved"
  13. `expectDb`
  14. `screenshot`
  15. `expectNoConsoleErrors`
- `apis.connection.validation` — Reject reserved and duplicate header names without saving (read-only)
  1. `goto` path=/dashboard/apis
  2. `click` target=@api-item
  3. `click` target=@connection-tab
  4. `fill` target=@header-name-0 value="Host"
  5. `fill` target=@header-value-0 value="demo"
  6. `assertText` text="This header is reserved for the gateway."
  7. `assertVisible` target=@save
  8. `screenshot`
  9. `expectNoConsoleErrors`

### Evaluation setup form (`evaluations.new`)

- Route: `dashboard.evaluations.new`
- Intent: Configure and start an evaluation: select saved agent profiles and test areas, provide API/SDK/auth/sandbox details, optional webhook config, and a scenario.
- Verification page: `features/evaluations-new.md`
- Preconditions: authenticated; tenant has >= 1 API; tenant has >= 1 ready agent profile
- Entry: `.eval-page`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `page` | `.eval-page` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:159` | yes | Page root. |
| `title` | `.eval-title` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:168` | yes | Heading 'Evaluation setup'. |
| `agent-profile` | `.eval-agent` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:230` | yes | Toggle a saved, verified agent profile. One profile per harness. |
| `area-core` | `.eval-area:has-text("Core API integration")` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:38` | yes | Test area toggle. All areas selected by default. |
| `area-webhooks` | `.eval-area:has-text("Webhooks")` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:55` | yes | Toggling this reveals the required webhook configuration block. Selected by default, so clicking hides it. |
| `api-version` | `#eval-api-version` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:276` | yes | API version to test. |
| `sdk-name` | `#eval-sdk-name` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:288` | yes | SDK package name. |
| `sdk-version` | `#eval-sdk-version` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:300` | yes | SDK version. |
| `auth-method` | `#eval-auth` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:316` | yes | Authentication method select. |
| `sandbox-url` | `#eval-sandbox-url` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:338` | yes | Read-only sandbox host from the API's saved connection. |
| `webhook-toggle` | `.eval-webhook-head` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:349` | yes | Collapse/expand webhook config. Visible only when Webhooks area is selected. |
| `webhook-event` | `#eval-webhook-event` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:377` | yes | Webhook event name. |
| `webhook-trigger` | `#eval-webhook-trigger` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:390` | yes | Webhook trigger select. |
| `scenario` | `#eval-scenario` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:427` | yes | Free-text scenario, max 2000 chars. No label; addressed by id. |
| `cancel` | `.eval-footer .btn-outline` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:442` | yes | Returns to the overview. |
| `start` | `.eval-footer .btn-primary` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:445` | yes | Submits the evaluation. Disabled until agents + areas are chosen (and webhook event provided when applicable). |
| `summary` | `.eval-summary` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:457` | yes | Live summary reflecting selections. |

**Flows**

- `evaluations.new.configure` — Toggle webhooks and verify the configuration + summary update (read-only)
  1. `goto` path=/dashboard/evaluations/new
  2. `assertVisible` target=@page
  3. `assertVisible` target=@webhook-toggle
  4. `click` target=@area-webhooks
  5. `assertHidden` target=@webhook-toggle
  6. `click` target=@area-webhooks
  7. `assertVisible` target=@webhook-toggle
  8. `click` target=@agent-profile
  9. `fill` target=@scenario value="Build a CLI that creates a payment and checks status."
  10. `assertText` text="Custom scenario provided"
  11. `screenshot`
  12. `expectNoConsoleErrors`
- `evaluations.new.refuse-without-connection` — Setup page reports an API without a saved connection and blocks Start (read-only)
  1. `goto` path=/dashboard/evaluations/new
  2. `assertVisible` target=@sandbox-url
  3. `assertText` text="This API is not connected."
  4. `screenshot`
  5. `expectNoConsoleErrors`
- `evaluations.new.start` — Start an evaluation and verify it is queued (mutating)
  1. `goto` path=/dashboard/evaluations/new
  2. `assertVisible` target=@start
  3. `fill` target=@scenario value="Self verify: create a payment and check its status."
  4. `click` target=@start
  5. `assertUrl` path=/dashboard/overview
  6. `expectInertia` path=flash.success
  7. `wait`
  8. `expectDb`
  9. `expectDb`
  10. `expectDb`
  11. `screenshot`
  12. `expectNoConsoleErrors`

### Agent profiles (`agents.page`)

- Route: `dashboard.agents`
- Intent: Manage reusable agent harness/model profiles, verify bring-your-own provider keys, and choose profiles in evaluation setup.
- Verification page: `features/agents-page.md`
- Preconditions: authenticated; agent profile migrations applied
- Entry: `.agents-page`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `page` | `.agents-page` | `apps/api/inertia/pages/dashboard/agents/index.tsx:40` | yes | Agent profile library page. |
| `add-agent` | `.agents-heading .btn-primary` | `apps/api/inertia/pages/dashboard/agents/index.tsx:71` | yes | Opens the reusable profile setup form. |
| `empty-state` | `.agents-empty-state` | `apps/api/inertia/pages/dashboard/agents/index.tsx:131` | yes | First profile onboarding state. |
| `profile-form` | `.agents-page--form` | `apps/api/inertia/pages/dashboard/agents/form.tsx:103` | yes | Create or edit profile form. |
| `provider-key` | `#agent-api-key` | `apps/api/inertia/pages/dashboard/agents/form.tsx:166` | yes | Password-masked provider key; edit screen leaves it blank unless replacing the saved value. |
| `test-connection` | `.agents-test-button` | `apps/api/inertia/pages/dashboard/agents/form.tsx:169` | yes | Verifies a new key before profile save. |
| `catalog-strip` | `.agents-catalog-strip` | `apps/api/inertia/pages/dashboard/agents/index.tsx:51` | yes | Latest flagship strip with Live/Curated provenance per provider. |
| `catalog-refresh` | `.agents-catalog-actions .agents-outline-button` | `apps/api/inertia/pages/dashboard/agents/form.tsx:352` | yes | Refresh the live model catalog on the profile form. |
| `model-select` | `#agent-model` | `apps/api/inertia/pages/dashboard/agents/form.tsx:320` | yes | Live model dropdown with flagship badges. |
| `show-all` | `.agents-catalog-actions .agents-outline-button` | `apps/api/inertia/pages/dashboard/agents/form.tsx:359` | yes | Toggle the full model list with details. |

**Flows**

- `agents.page.render` — Render agent profiles (read-only)
  1. `goto` path=/dashboard/agents
  2. `assertVisible` target=@page
  3. `assertText` text="Agents"
  4. `expectInertia` path=component
  5. `screenshot`
  6. `expectNoConsoleErrors`
- `agents.page.open-setup` — Open the profile setup form (read-only)
  1. `goto` path=/dashboard/agents/new
  2. `assertVisible` target=@profile-form
  3. `assertVisible` target=@provider-key
  4. `screenshot`
  5. `expectNoConsoleErrors`
- `agents.page.mobile-render` — Render the profile library on mobile (read-only)
  1. `goto` path=/dashboard/agents
  2. `setViewport`
  3. `assertVisible` target=@page
  4. `screenshot`
  5. `expectNoConsoleErrors`
- `agents.page.catalog-strip` — Show latest flagship models per provider (read-only)
  1. `goto` path=/dashboard/agents
  2. `assertVisible` target=@catalog-strip
  3. `assertText` text="Latest flagship models"
  4. `expectInertia` path=props.catalogByProvider.openai.models.0.id
  5. `screenshot`
  6. `expectNoConsoleErrors`
- `agents.page.model-dropdown-refresh` — Open model dropdown, show all, and refresh (read-only)
  1. `goto` path=/dashboard/agents/new
  2. `assertVisible` target=@model-select
  3. `expectInertia` path=props.catalogByProvider.openai.models.0.id
  4. `click` target=@show-all
  5. `assertText` text="flagship"
  6. `click` target=@catalog-refresh
  7. `wait`
  8. `screenshot`
  9. `expectNoConsoleErrors`

### Programmatic evaluation API (`api.v1.evaluations`)

- Route: `api.v1.evaluations.store`
- Intent: POST /api/v1/evaluations creates an evaluation for the current tenant, dispatches it to the Dispatch Worker, and returns 202 with serialized evaluation + runs once accepted; 422 with field errors; 502 when the Dispatch Worker is unreachable. Session-authenticated.
- Verification page: `features/api-v1-evaluations.md`
- Preconditions: authenticated; tenant has >= 1 API

### Evaluations — list and API map (`evaluations.index`)

- Route: `dashboard.evaluations.index`
- Intent: Browse evaluations across APIs with a single-select API filter, an API tile or flow map, status tabs, and a table.
- Verification page: `features/evaluations-index.md`
- Preconditions: authenticated; tenant has >= 1 API
- Entry: `.page-sections`

| Element | Selector | Source | Stable | Description |
| --- | --- | --- | --- | --- |
| `filter-button` | `.evals-filter-button` | `apps/api/inertia/pages/dashboard/evaluations/index.tsx:186` | no | API filter button. |
| `tabs` | `.evals-tabs` | `apps/api/inertia/pages/dashboard/evaluations/index.tsx:510` | no | Status tab row. |
| `table` | `table.table` | `apps/api/inertia/pages/dashboard/evaluations/index.tsx:527` | yes | Evaluations table. |

**Flows**

- `evaluations.index.render` — Render the evaluations list (read-only)
  1. `goto` path=/dashboard/evaluations
  2. `assertVisible` target=@table
  3. `assertText` text="Evaluations"
  4. `screenshot`
  5. `expectNoConsoleErrors`
