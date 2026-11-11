# Dashboard shell and sidebar navigation

The persistent dashboard shell wraps every authenticated page: a left sidebar (navigation, workspace switcher, New evaluation CTA) and a top bar (hamburger, sync label, search field, notifications bell).

> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.

- Route: `dashboard.overview`
- Feature id: `shell.sidebar`

## Sub-features

- `shell-nav` Sidebar navigation: Overview, APIs, Evaluations, and Agents are route links; Tasks and Settings are inert. Counts are hardcoded.
- `mobile-drawer` Hamburger opens the sidebar over an overlay; the overlay dismisses it.
- `new-evaluation-cta` Sidebar CTA linking to the evaluation setup page.
- `topbar-search` Topbar search input, present but not wired to behavior.
- `topbar-notifications` Notification bell, present but not wired to behavior.

## How to get to it (user POV)

- Open any authenticated dashboard route (/dashboard/overview or /dashboard/evaluations/new); the shell renders around the page content.
- At narrow viewports, choose Open navigation (the hamburger) in the top bar to slide the sidebar in; dismiss it with the overlay.
- Choose New evaluation in the sidebar CTA to reach the evaluation setup form.

## Driving it with self-verification

Preconditions:

- `verify.mjs doctor` reports the app reachable at the resolved base URL.
- authenticated

- **Open the mobile sidebar and dismiss it.** `shell.sidebar.responsive-nav` (read-only).
  - Run `node .opencode/skill/self-verification/scripts/verify.mjs feature shell.sidebar --flow responsive-nav`.
  - Steps: 1. `goto /dashboard/overview` · 2. `setViewport` · 3. `assertVisible @nav-open` · 4. `click @nav-open` · 5. `assertVisible @sidebar state=open` · 6. `screenshot` · 7. `click @nav-close` · 8. `assertHidden @nav-close` · 9. `expectNoConsoleErrors`.
  - Passes when the flow reports PASS; evidence lands in `apps/api/tmp/self-verify/<timestamp>-shell.sidebar.responsive-nav/`.

## Gotchas

- Overview, APIs, Evaluations, and Agents are real route links. Tasks and Settings are inert anchors (href="#", preventDefault); never assert a route change from Tasks or Settings.
- Sidebar nav counts and the workspace switcher are hardcoded mock data, not tenant data.
- The hamburger is hidden above the 900px breakpoint, and the overlay mounts only after the hamburger opens the sidebar (the flow sets a 480px viewport); at 1440px the sidebar is always visible and nav-open is absent.
- The mobile overlay covers the sidebar's center; click the overlay at a corner position, never its center.
- Do not drive the shell through port 3333 (the user's reserved server); it can be a stale build.
