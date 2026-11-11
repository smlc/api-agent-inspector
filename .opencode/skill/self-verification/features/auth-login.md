# Login

Login authenticates an existing user from stored credentials and starts a session.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `login`
- Feature id: `auth.login`

## Sub-features

- `login-open` The guest-only /login form.
- `login-submit` Authenticates existing credentials and starts a session.

## How to get to it (user POV)

- Visit /login while signed out.
- Enter Email and Password, then choose Login.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- unauthenticated
- existing user credentials

- **Log in with credentials from SELF_VERIFY_EMAIL / SELF_VERIFY_PASSWORD.** `auth.login.login` (read-only, credentials).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature auth.login --flow login`.
  - Steps: 1. `goto /login` · 2. `fill @email "{{env:SELF_VERIFY_EMAIL}}"` · 3. `fill @password "{{env:SELF_VERIFY_PASSWORD}}"` · 4. `click @submit` · 5. `assertUrl /dashboard/overview` · 6. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-auth.login.login/`.

## Gotchas

- Requires SELF_VERIFY_EMAIL / SELF_VERIFY_PASSWORD; `verify.mjs auth --login` fails fast when they are unset.
- Login lands on /dashboard/overview.
- Wrong credentials re-render the form with an error; there is no distinct error route.
- Prefer `verify.mjs auth` (signup) for a disposable session; `--login` is for a known account only.
