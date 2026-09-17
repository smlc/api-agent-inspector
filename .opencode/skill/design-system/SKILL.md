---
name: design-system
description: Use when creating or modifying any UI — pages, components, layouts, styling, Tailwind classes, or CSS — in this repo. Enforces the project's design system ("Dub-style frosted link dashboard on rice paper") defined in DESIGN.md, tokens.json, and variables.css.
---

# Design System: API Agent Inspector UI

All UI must follow the design system defined in these files:

- `.opencode/skill/design-system/DESIGN.md` — full style reference: tokens, components, do's/don'ts, surfaces, elevation, imagery, layout. **Read it before building any non-trivial UI.**
- `.opencode/skill/design-system/variables.css` — CSS custom properties (source of truth for styling).
- `.opencode/skill/design-system/tokens.json` — W3C design tokens (colors, typography, spacing, radius, shadows, surfaces) with role descriptions.
- `docs/api-agent-readiness-ui-spec.md` — screen-by-screen product UI spec (structure, screens, states).

## Core aesthetic

Quiet, editorial SaaS: near-white canvas held together by **1px hairline borders, not shadows**. Dense monochrome typography, one electric blue accent, compact spacing. Never drift toward shadow-heavy Material-style design.

## Non-negotiable rules

1. **Tokens only.** Use the CSS variables from `variables.css`. Never hardcode hex values, ad-hoc font sizes, or off-scale spacing.
2. **Borders over shadows.** Default container: white bg + `1px solid #e5e5e5` (`--color-ash`), no shadow. Shadows only for: subtle 1px lift on primary buttons, 4px outer ring on elevated cards/mockups, layered md/lg on hero showcase.
3. **Radius vocabulary is closed:** `9999px` (tags/badges/pills), `16px` (large feature cards), `12px` (cards), `8px` (buttons), `6px` (inputs). Nothing else.
4. **Typography:** Satoshi weight 500 ONLY at 36–48px display headlines. Inter for everything ≤30px (400 body, 500 emphasis/buttons, 600 important labels). Geist Mono for code/technical metadata. Body = 16px/1.5 canonical; 14px dense data; 11–12px micro-labels. Use the `--text-*` / `--leading-*` scale.
5. **Color discipline:** text `#171717` (never pure black for body); muted `#737373`; accent `#2563eb` (Electric Blue) for links/active/highlights only — never large fills; primary CTA fill `#000000` or `#1e40af` — exactly one committed action per surface; soft tints (`#dcfce7`, `#dbeaff`, light yellow) only on small badges, never large surfaces; exactly one chromatic accent per component; conic gradient reserved for logo/brand only.
6. **Spacing:** 4px base unit, compact density. Use `--spacing-*` scale. Card padding 16px, element gap 8px, section gap 64px, page max-width 1200px.
7. **Status colors:** prefer semantic intent (completed = soft mint tint + dot, pending = light yellow/orange wash) in pill badges, per `DESIGN.md` components.

## Component recipes

Reusable patterns with exact specs live in `DESIGN.md` → "Components" and "Example Component Prompts". Common ones:

- **Dashboard Card**: white bg, 1px `#e5e5e5` border, 12px radius, 16px padding, no shadow.
- **Primary CTA**: `#000000` bg, white text, 8px radius (or 9999px pill per prompt 3), subtle `--shadow-subtle`.
- **Outlined Action Button**: white bg, `#171717` text, 1px `#e5e5e5` border, 8px radius.
- **Input Field**: white bg, 1px near-black border (signature — inputs use `#111827`/black border, not `#e5e5e5`), 6px radius.
- **Pill Tag/Badge**: 9999px radius, one accent color, compact padding.
- **Table Row**: 1px `#e5e5e5` bottom border, generous vertical padding, 14–16px text.
- **Sidebar Nav Item**: 8px radius, `#171717` text, active = soft blue fill `#dbeaff`.

## App-specific UI

The product is a dashboard app (sidebar + top bar + content). Screen structure, navigation, tables, charts, states, and empty states are specified in `docs/api-agent-readiness-ui-spec.md` — consult it for any screen-level work (Overview, APIs, Evaluations, Tasks, Agents, Settings).

## Workflow

1. Read `.opencode/skill/design-system/DESIGN.md` (at minimum: Tokens, Components, Do's and Don'ts) before writing UI code.
2. Check `docs/api-agent-readiness-ui-spec.md` for the screen being built.
3. Style exclusively with tokens from `variables.css` (import it or copy its `:root` block into the app's global CSS). The repo currently uses plain CSS — Tailwind is not installed, so don't assume Tailwind utilities are available unless they've been added.
4. Before finishing, self-check against the "Don't" list in `DESIGN.md`: no heavy shadows, no pure-black body text, no blue large fills, no mixed accents on one component, no off-vocabulary radii, no Satoshi below 36px, no decorative gradients on UI.
