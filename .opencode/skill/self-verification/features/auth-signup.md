# Self-signup

Self-signup creates a brand-new tenant and user in one submission and starts a session, landing on the home page.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `signup`
- Feature id: `auth.signup`

## Sub-features

- `signup-open` The guest-only /signup form.
- `signup-submit` Creates a tenant + user and starts a session.
- `signup-validate` Server-side validation errors render beneath each field.

## How to get to it (user POV)

- Visit /signup while signed out (the guest middleware redirects authenticated users away).
- Fill Organization name, Full name (optional), Email, Password and Confirm password, then choose Sign up.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- unauthenticated

- **Create a fresh tenant and user, then land on the dashboard.** `auth.signup.signup` (mutating).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature auth.signup --flow signup --allow-mutating`.
  - Steps: 1. `goto /signup` · 2. `assertVisible @heading` · 3. `fill @org "Self Verify {{unique}}"` · 4. `fill @full-name "Self Verify Agent"` · 5. `fill @email "self-verify+{{unique}}@example.com"` · 6. `fill @password "verify-pass-123"` · 7. `fill @password-confirmation "verify-pass-123"` · 8. `click @submit` · 9. `assertText "It works"` · 10. `screenshot` · 11. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-auth.signup.signup/`.

## Gotchas

- Signup creates a real tenant + user in the dev database; every run needs a unique email or it fails on the uniqueness rule (the flow uses the {{unique}} token).
- Password must be 8-32 characters and Organization name 2-120 characters.
- Full name is optional; the form submits without it.
- POST redirects to / (home), not the dashboard — assert the home landing ('It works'), not /dashboard/overview.
- This flow saves the Playwright storage state for other authenticated flows; re-run it to get a fresh tenant when a flow's data preconditions no longer hold.

