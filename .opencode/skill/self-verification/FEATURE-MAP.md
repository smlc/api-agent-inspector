# Feature Map

> AUTO-GENERATED from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand.

Canonical map: `feature-map.json` · routes: 10 · features: 8

## Routes

| Route                         | Methods   | Path                         | Page                                                   | Auth | Intent                                                                                                                                                                                                                      |
| ----------------------------- | --------- | ---------------------------- | ------------------------------------------------------ | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `home`                        | GET       | `/`                          | `apps/api/inertia/pages/home.tsx`                      | no   | Default AdonisJS starter landing page (hero + docs cards). Not product UI yet.                                                                                                                                              |
| `dashboard.redirect`          | GET       | `/dashboard`                 | —                                                      | no   | Redirects to /dashboard/overview.                                                                                                                                                                                           |
| `signup`                      | GET, POST | `/signup`                    | `apps/api/inertia/pages/auth/signup.tsx`               | no   | Create a tenant + user, then log in. POST redirects to / (home).                                                                                                                                                            |
| `login`                       | GET, POST | `/login`                     | `apps/api/inertia/pages/auth/login.tsx`                | no   | Authenticate an existing user. POST redirects to / (home).                                                                                                                                                                  |
| `logout`                      | POST      | `/logout`                    | —                                                      | yes  | Log out the web session. No UI trigger exists yet (sidebar user button is inert).                                                                                                                                           |
| `dashboard.overview`          | GET       | `/dashboard/overview`        | `apps/api/inertia/pages/dashboard/overview.tsx`        | yes  | Primary dashboard. Renders one of three states: Get started (no API), First evaluation (API, no evaluations), or the full overview (evaluations exist).                                                                     |
| `dashboard.apis.store`        | POST      | `/dashboard/apis`            | —                                                      | yes  | Create an API for the current tenant. Flashes `apiCreated` and redirects to /dashboard/overview.                                                                                                                            |
| `dashboard.evaluations.store` | POST      | `/dashboard/evaluations`     | —                                                      | yes  | Create an evaluation from the setup form. Flashes `success` = 'Evaluation queued' and redirects to /dashboard/overview.                                                                                                     |
| `dashboard.evaluations.new`   | GET       | `/dashboard/evaluations/new` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx` | yes  | Evaluation setup form: choose agents, test areas, configuration, and scenario. Redirects to overview if the tenant has no API.                                                                                              |
| `api.v1.evaluations.store`    | POST      | `/api/v1/evaluations`        | —                                                      | yes  | Programmatic evaluation creation for the current tenant. Returns 202 after the Dispatch Worker accepts the dispatch, with serialized evaluation + runs; 422 with field errors; 502 when the Dispatch Worker is unreachable. |

## Features

### Dashboard shell and sidebar navigation (`shell.sidebar`)

- Route: `dashboard.overview`
- Intent: Persistent dashboard chrome: sidebar nav, responsive hamburger menu, workspace switcher, New evaluation CTA, topbar search and notifications.
- Preconditions: authenticated
- Entry: `.app-shell`

| Element              | Selector              | Source                                       | Stable | Description                                                                   |
| -------------------- | --------------------- | -------------------------------------------- | ------ | ----------------------------------------------------------------------------- |
| `sidebar`            | `.sidebar`            | `apps/api/inertia/layouts/dashboard.tsx:226` | yes    | Left navigation; gets `sidebar--open` on small viewports.                     |
| `nav-open`           | `.topbar-menu-btn`    | `apps/api/inertia/layouts/dashboard.tsx:286` | yes    | Hamburger button shown at narrow widths.                                      |
| `nav-close`          | `.overlay`            | `apps/api/inertia/layouts/dashboard.tsx:221` | yes    | Overlay shown while the mobile sidebar is open.                               |
| `new-evaluation-cta` | `.sidebar-cta a`      | `apps/api/inertia/layouts/dashboard.tsx:244` | yes    | Primary sidebar CTA linking to the evaluation setup page.                     |
| `nav-item-overview`  | `.sidebar-nav-item`   | `apps/api/inertia/layouts/dashboard.tsx:195` | no     | Nav items are inert anchors (href="#", preventDefault). Counts are hardcoded. |
| `search`             | `.search-field input` | `apps/api/inertia/layouts/dashboard.tsx:297` | yes    | Topbar search input. Not wired to behavior yet.                               |
| `notifications`      | `.icon-btn`           | `apps/api/inertia/layouts/dashboard.tsx:299` | yes    | Bell button with an unread dot. Not wired to behavior yet.                    |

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
- Preconditions: unauthenticated
- Entry: `.form-container`

| Element                 | Selector                | Source                                      | Stable | Description                              |
| ----------------------- | ----------------------- | ------------------------------------------- | ------ | ---------------------------------------- |
| `heading`               | `.form-container h1`    | `apps/api/inertia/pages/auth/signup.tsx:5`  | yes    | Page heading.                            |
| `org`                   | `#organizationName`     | `apps/api/inertia/pages/auth/signup.tsx:18` | yes    | Organization (tenant) name. 2-120 chars. |
| `full-name`             | `#fullName`             | `apps/api/inertia/pages/auth/signup.tsx:29` | yes    | Optional full name.                      |
| `email`                 | `#email`                | `apps/api/inertia/pages/auth/signup.tsx:40` | yes    | Unique email address.                    |
| `password`              | `#password`             | `apps/api/inertia/pages/auth/signup.tsx:52` | yes    | Password, 8-32 chars.                    |
| `password-confirmation` | `#passwordConfirmation` | `apps/api/inertia/pages/auth/signup.tsx:64` | yes    | Must match password.                     |
| `submit`                | `button[type="submit"]` | `apps/api/inertia/pages/auth/signup.tsx:75` | yes    | Submits the signup form.                 |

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
- Intent: Authenticate an existing user. Redirects to home on success.
- Preconditions: unauthenticated; existing user credentials
- Entry: `.form-container`

| Element    | Selector                | Source                                     | Stable | Description             |
| ---------- | ----------------------- | ------------------------------------------ | ------ | ----------------------- |
| `email`    | `#email`                | `apps/api/inertia/pages/auth/login.tsx:20` | yes    | Account email.          |
| `password` | `#password`             | `apps/api/inertia/pages/auth/login.tsx:32` | yes    | Account password.       |
| `submit`   | `button[type="submit"]` | `apps/api/inertia/pages/auth/login.tsx:39` | yes    | Submits the login form. |

**Flows**

- `auth.login.login` — Log in with credentials from SELF_VERIFY_EMAIL / SELF_VERIFY_PASSWORD (read-only, credentials)
  1. `goto` path=/login
  2. `fill` target=@email value="{{env:SELF_VERIFY_EMAIL}}"
  3. `fill` target=@password value="{{env:SELF_VERIFY_PASSWORD}}"
  4. `click` target=@submit
  5. `assertUrl` path=/
  6. `expectNoConsoleErrors`

### Overview — Get started (no API yet) (`overview.get-started`)

- Route: `dashboard.overview`
- Intent: First-run onboarding shown when the tenant has no API. Explains the 3 steps and opens the Create API modal.
- Preconditions: authenticated; tenant has 0 APIs
- Entry: `.get-started`

| Element          | Selector                      | Source                                              | Stable | Description                                     |
| ---------------- | ----------------------------- | --------------------------------------------------- | ------ | ----------------------------------------------- |
| `root`           | `.get-started`                | `apps/api/inertia/pages/dashboard/overview.tsx:297` | yes    | Get started container.                          |
| `title`          | `.get-started-title`          | `apps/api/inertia/pages/dashboard/overview.tsx:299` | yes    | Heading 'Get started'.                          |
| `step-add-api`   | `.step-title--link`           | `apps/api/inertia/pages/dashboard/overview.tsx:321` | no     | Active step 1 link; opens the Create API modal. |
| `add-first-api`  | `.get-started-cta`            | `apps/api/inertia/pages/dashboard/overview.tsx:337` | no     | Primary CTA; opens the Create API modal.        |
| `modal`          | `.modal`                      | `apps/api/inertia/pages/dashboard/overview.tsx:452` | yes    | Create API dialog.                              |
| `modal-overlay`  | `.modal-overlay`              | `apps/api/inertia/pages/dashboard/overview.tsx:451` | yes    | Click outside to close the dialog.              |
| `modal-close`    | `.modal-close`                | `apps/api/inertia/pages/dashboard/overview.tsx:460` | yes    | X button in the dialog header.                  |
| `modal-name`     | `#create-api-name`            | `apps/api/inertia/pages/dashboard/overview.tsx:471` | yes    | API name.                                       |
| `modal-docs-url` | `#create-api-docs-url`        | `apps/api/inertia/pages/dashboard/overview.tsx:485` | yes    | API documentation URL.                          |
| `modal-cancel`   | `.modal-actions .btn-outline` | `apps/api/inertia/pages/dashboard/overview.tsx:499` | yes    | Cancel and close.                               |
| `modal-submit`   | `.modal-actions .btn-primary` | `apps/api/inertia/pages/dashboard/overview.tsx:502` | yes    | Submit the API form.                            |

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
- Preconditions: authenticated; tenant has >= 1 API; tenant has 0 evaluations
- Entry: `.first-eval`

| Element          | Selector                   | Source                                              | Stable | Description                                  |
| ---------------- | -------------------------- | --------------------------------------------------- | ------ | -------------------------------------------- |
| `banner`         | `.first-eval-banner`       | `apps/api/inertia/pages/dashboard/overview.tsx:360` | yes    | Success banner driven by flash `apiCreated`. |
| `banner-dismiss` | `.first-eval-banner-close` | `apps/api/inertia/pages/dashboard/overview.tsx:368` | yes    | Dismisses the banner (client state only).    |
| `api-card`       | `.first-eval-card`         | `apps/api/inertia/pages/dashboard/overview.tsx:382` | yes    | Connected API card.                          |
| `run-first`      | `.first-eval-cta`          | `apps/api/inertia/pages/dashboard/overview.tsx:401` | no     | Links to the evaluation setup page.          |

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
- Preconditions: authenticated; tenant has >= 1 evaluation
- Entry: `.page-sections`

| Element              | Selector                              | Source                                              | Stable | Description                                                         |
| -------------------- | ------------------------------------- | --------------------------------------------------- | ------ | ------------------------------------------------------------------- |
| `kpi-grid`           | `.kpi-grid`                           | `apps/api/inertia/pages/dashboard/overview.tsx:540` | yes    | Three KPI cards.                                                    |
| `chart`              | `.chart-svg`                          | `apps/api/inertia/pages/dashboard/overview.tsx:200` | yes    | Readiness trend line chart (SVG).                                   |
| `apis-table`         | `.split-grid .card`                   | `apps/api/inertia/pages/dashboard/overview.tsx:589` | no     | Monitored APIs table. Data is currently hardcoded static mock data. |
| `issues`             | `.issue-list`                         | `apps/api/inertia/pages/dashboard/overview.tsx:653` | yes    | Issues to fix list. Static mock data.                               |
| `recent-evaluations` | `.page-sections > .card:last-of-type` | `apps/api/inertia/pages/dashboard/overview.tsx:681` | no     | Recent evaluations table driven by real data.                       |

**Flows**

- `overview.dashboard.render` — Render the full dashboard (read-only)
  1. `goto` path=/dashboard/overview
  2. `assertVisible` target=@chart
  3. `assertText` text="Recent evaluations"
  4. `screenshot`
  5. `expectNoConsoleErrors`

### Evaluation setup form (`evaluations.new`)

- Route: `dashboard.evaluations.new`
- Intent: Configure and start an evaluation: select coding agents, test areas, provide API/SDK/auth/sandbox details, optional webhook config, and a scenario. Live summary on the right.
- Preconditions: authenticated; tenant has >= 1 API
- Entry: `.eval-page`

| Element           | Selector                                      | Source                                                     | Stable | Description                                                                                                    |
| ----------------- | --------------------------------------------- | ---------------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------- |
| `page`            | `.eval-page`                                  | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:159` | yes    | Page root.                                                                                                     |
| `title`           | `.eval-title`                                 | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:168` | yes    | Heading 'Evaluation setup'.                                                                                    |
| `agent-codex`     | `.eval-agent`                                 | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:200` | yes    | Toggle Codex. Selected by default.                                                                             |
| `agent-claude`    | `.eval-agent`                                 | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:31`  | yes    | Toggle Claude Code.                                                                                            |
| `agent-opencode`  | `.eval-agent`                                 | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:32`  | yes    | Toggle OpenCode.                                                                                               |
| `area-core`       | `.eval-area:has-text("Core API integration")` | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:38`  | yes    | Test area toggle. All areas selected by default.                                                               |
| `area-webhooks`   | `.eval-area:has-text("Webhooks")`             | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:55`  | yes    | Toggling this reveals the required webhook configuration block. Selected by default, so clicking hides it.     |
| `api-version`     | `#eval-api-version`                           | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:276` | yes    | API version to test.                                                                                           |
| `sdk-name`        | `#eval-sdk-name`                              | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:288` | yes    | SDK package name.                                                                                              |
| `sdk-version`     | `#eval-sdk-version`                           | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:300` | yes    | SDK version.                                                                                                   |
| `auth-method`     | `#eval-auth`                                  | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:316` | yes    | Authentication method select.                                                                                  |
| `sandbox-url`     | `#eval-sandbox-url`                           | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:338` | yes    | Base URL for testing.                                                                                          |
| `webhook-toggle`  | `.eval-webhook-head`                          | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:349` | yes    | Collapse/expand webhook config. Visible only when Webhooks area is selected.                                   |
| `webhook-event`   | `#eval-webhook-event`                         | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:377` | yes    | Webhook event name.                                                                                            |
| `webhook-trigger` | `#eval-webhook-trigger`                       | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:390` | yes    | Webhook trigger select.                                                                                        |
| `scenario`        | `#eval-scenario`                              | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:427` | yes    | Free-text scenario, max 2000 chars. No label; addressed by id.                                                 |
| `cancel`          | `.eval-footer .btn-outline`                   | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:442` | yes    | Returns to the overview.                                                                                       |
| `start`           | `.eval-footer .btn-primary`                   | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:445` | yes    | Submits the evaluation. Disabled until agents + areas are chosen (and webhook event provided when applicable). |
| `summary`         | `.eval-summary`                               | `apps/api/inertia/pages/dashboard/evaluations/new.tsx:457` | yes    | Live summary reflecting selections.                                                                            |

**Flows**

- `evaluations.new.configure` — Toggle webhooks and verify the configuration + summary update (read-only)
  1. `goto` path=/dashboard/evaluations/new
  2. `assertVisible` target=@page
  3. `assertVisible` target=@webhook-toggle
  4. `click` target=@area-webhooks
  5. `assertHidden` target=@webhook-toggle
  6. `click` target=@area-webhooks
  7. `assertVisible` target=@webhook-toggle
  8. `click` target=@agent-claude
  9. `fill` target=@scenario value="Build a CLI that creates a payment and checks status."
  10. `assertText` text="Custom scenario provided"
  11. `screenshot`
  12. `expectNoConsoleErrors`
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
  11. `expectDb`
  12. `expectDb`
  13. `expectDb`
  14. `expectDb`
  15. `screenshot`
  16. `expectNoConsoleErrors`

### Programmatic evaluation API (`api.v1.evaluations`)

- Route: `api.v1.evaluations.store`
- Intent: POST /api/v1/evaluations creates an evaluation for the current tenant, dispatches it to the Dispatch Worker, and returns 202 with serialized evaluation + runs once accepted; 422 with field errors; 502 when the Dispatch Worker is unreachable. Session-authenticated.
- Preconditions: authenticated; tenant has >= 1 API
