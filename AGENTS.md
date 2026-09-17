# AGENTS.md

Guidance for coding agents working in this repository.

## What this project is

**API Agent Inspector** measures whether autonomous coding agents (Codex, Claude Code, etc.) can discover, integrate, test, and use an API to build a real working solution. It is an **API developer-experience and agent-readiness testing platform**, not a generic coding-agent benchmark.

Read these first before making product or architecture decisions:

- `docs/api-agent-readiness-product-brief.md` — why the product exists, primitives, MVP scope.
- `docs/api-agent-readiness-technical-design-updated.md` — stack, architecture, abstractions, lifecycle.
- `README.md` — monorepo layout and commands.

## Status

This repository is an **initialized skeleton**. The product is not implemented yet. Packages export empty stubs; build out from the documented interfaces.

## Knowledge capture (required)

This repo is the source of truth for future agents. Whenever you learn something durable and non-obvious — a command, a gotcha, a resolved ambiguity, a new interface, a decision that was made, a corrected assumption — you must record it:

1. Update `AGENTS.md` for agent-facing conventions, commands, and workflow rules.
2. Update the relevant `docs/*.md` file for product or architecture knowledge.
3. **Stop and show the user the exact proposed edit, and ask for confirmation before writing it.** Do not silently modify `AGENTS.md` or `docs/`.
4. If the user declines, do not write it; if they approve, apply it and mention where it was recorded.

Keep entries concise, factual, and free of one-off session details that will not help a future agent.

## Monorepo layout

```
apps/
  api/        AdonisJS control plane + React/Inertia dashboard
  worker/     Node.js evaluation worker (orchestrator)
packages/
  shared/     Shared types and contracts
  execution/  ExecutionEnvironment abstraction (Local Docker / Cloudflare Sandbox)
  agents/     AgentHarness abstraction (Codex / Claude Code)
  graders/    Grader abstraction (static / API / state / browser)
```

## Commands

Run from the repo root (Turborepo fans out across workspaces):

```sh
pnpm install
pnpm dev         # all dev servers/watchers
pnpm build       # build all packages and apps
pnpm lint        # lint everything
pnpm typecheck   # typecheck everything
pnpm test        # run all test suites
pnpm format      # prettier across **/*.{ts,tsx,md,json}
```

Target a single workspace:

```sh
pnpm --filter api dev
pnpm --filter @api-agent-inspector/worker test
```

Testing: **Vitest** for `worker` and the `packages/*`; **Japa** (`node ace test`) for `apps/api`.

Always run `pnpm lint` and `pnpm typecheck` after changes. Run the relevant `test` suite when touching behavior.

## Conventions

- **TypeScript end-to-end**, ESM only (`"type": "module"`). Use `.js` extensions in relative imports (NodeNext resolution).
- Follow `tsconfig.base.json`: `strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`. Do not weaken these.
- Package names use the `@api-agent-inspector/*` scope; internal deps use `workspace:*`.
- AdonisJS code uses `#` import aliases (`#controllers/*`, `#models/*`, `#services/*`, etc. — see `apps/api/package.json`) and [IoC container bindings](https://docs.adonisjs.com/guides/concepts/dependency-injection). Follow the existing file structure (`app/controllers`, `app/models`, `app/middleware`, `config/`, `start/`, `database/migrations`).
- Lint: `@adonisjs/eslint-config` (+ `react`) in `apps/api`; `@eslint/js` + `typescript-eslint` in the worker and packages. Prettier with `@adonisjs/prettier-config` in `apps/api`, root Prettier elsewhere.
- **Do not add code comments** unless explicitly requested.
- Never commit `build/`, `dist/`, `.turbo/`, `.adonisjs/`, or `.env` files.
- **UI design system:** All UI work must follow the repo design system — read `DESIGN.md` and use tokens from `variables.css` (all in `.opencode/skill/design-system/`). Screen specs live in `docs/api-agent-readiness-ui-spec.md`. The `design-system` skill (`.opencode/skill/design-system/SKILL.md`) must be loaded when creating or modifying any UI.

## Architecture rules

Keep the architectural boundary intact:

```
AdonisJS        = Control Plane   (auth, orgs, APIs, tasks, agents, evaluations, results, recommendations, dashboard)
Node.js worker  = Orchestrator    (harnesses, graders, evidence collection, scoring)
Cloudflare      = Execution Plane (isolated sandboxes, command execution, artifacts)
```

- The **worker must depend on interfaces, not Cloudflare-specific APIs.** Cloudflare Sandbox SDK access belongs behind the `ExecutionEnvironment` adapter (`packages/execution`).
- Durable state lives in **PostgreSQL**; the sandbox is ephemeral execution state. Copy logs/artifacts out before teardown.
- **AdonisJS owns state**, the execution plane owns isolation. Send IDs over the queue, not full config; the worker reloads current state from the DB.
- Extend the documented abstractions instead of inventing parallel ones:
  - `ExecutionEnvironment` (`packages/execution`) — create/writeFile/readFile/exec/collectArtifacts/destroy.
  - `AgentHarness` (`packages/agents`) — `run(AgentRunInput): Promise<AgentRunResult>`.
  - `Grader` (`packages/graders`) — `run(GraderInput): Promise<GraderResult>`.
- Add new types/contracts to `packages/shared` and consume them from `worker` and `packages/*`.

## Evaluation principles

These are non-negotiable design constraints from the product brief:

- **Measure real outcomes, not generated code looking plausible.** Graders verify observable behavior (API responses, provider/DB state, UI results), not code shape.
- **Prefer deterministic graders.** LLM judging may summarize evidence later but must never be the pass/fail source of truth.
- **Evidence is first-class.** Every result carries pass/fail/partial status, expected vs observed behavior, structured values, duration, failure category, and evidence references. Never store a bare score.
- **Classify failures and distinguish** API/DX weakness from agent weakness, environment weakness, infrastructure failure, and grader failure.
- **Fairness:** keep API version, docs version, SDK version, repository, task instructions, credentials, runtime, network policy, graders, timeout, and resource limits constant across agents.
- **Idempotent, retry-safe worker:** unique run IDs, attempt numbers, lease/claim, explicit state transitions, duplicate-result protection, cleanup in `finally`. Retry infrastructure failures, not ordinary task failures.

## Security (must-follow)

- Never expose customer secrets to the frontend, task instructions, or repositories.
- Use evaluation-scoped credentials; prefer short-lived credentials or a credential proxy.
- Redact secrets from logs and artifacts.
- Restrict outbound network access and command execution; validate file paths.
- Authenticate internal execution routes (`/internal/...`) with service-to-service auth; add request IDs, audit logs, rate limits, and command timeouts.
- Apply retention policies to evidence and artifacts.

## Scope discipline

Do not build ahead of MVP scope. Explicitly out of scope initially: large agent leaderboards, a generic benchmark marketplace, automatic documentation rewriting, LLM judging as the foundation, hundreds of tasks per API, adding many harnesses, complex live-streaming UI, full CI/CD integration, and public badges. Start with ~5 tasks and 2 harnesses.

## Open questions

Design decisions still open are listed in the technical design ("Open technical questions") and product brief ("Key open questions"). When a task depends on one, prefer the simplest option consistent with the phases in the technical design, and surface the decision rather than silently inventing a contract.
