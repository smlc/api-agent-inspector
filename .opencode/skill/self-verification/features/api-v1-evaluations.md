# Programmatic evaluation API

Programmatic evaluation creation: POST /api/v1/evaluations creates an evaluation for the current tenant, dispatches it, and returns 202 with the serialized evaluation and runs.

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `api.v1.evaluations.store`
- Feature id: `api.v1.evaluations`

## Sub-features

- `create-202` A valid payload returns 202 with the evaluation and runs after dispatch acceptance.
- `create-422` Validation failures return 422 with field errors. Unusable API connections and invalid agent/area selections also return 422.
- `create-502` An unreachable Dispatch Worker returns 502 after the evaluation row is already stored, so the evaluation can be redispatched later.
- `create-401` A request without a session is redirected to / (302), not rejected with 401. A session without a tenant returns 403.

## How to get to it (user POV)

- Send an authenticated HTTP POST to /api/v1/evaluations with the session cookie (there is no UI surface).

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated
- tenant has >= 1 API

- No UI flow is mapped for this feature. Drive it directly (HTTP/CLI) and record the evidence manually.

## Gotchas

- Session-authenticated (cookie + CSRF), not an API-key surface; there is no UI entry point.
- This feature has no UI flow in the map — verify it with curl + the session cookie, or a Japa functional test, plus a read of the created rows.
- Response status depends on the Dispatch Worker: 202 when it accepts, 502 when unreachable.
- Live check that creates nothing: with a session from `verify.mjs auth`, POST `{}` with `Accept: application/json`, a `Cookie` header built from the cookies in `apps/api/tmp/self-verify/auth.state.json`, and `X-XSRF-TOKEN` set to the decoded XSRF-TOKEN cookie. Expect 422 with field errors. Without a session, expect a 302 to /.
