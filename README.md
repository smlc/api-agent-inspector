# API Agent Inspector

A TypeScript-based platform that measures whether autonomous coding agents can discover, integrate, test, and use an API to build a real working solution.

See [`docs/api-agent-readiness-technical-design-updated.md`](./docs/api-agent-readiness-technical-design-updated.md) for the full technical design.

## Monorepo layout

```
.
├── apps/
│   ├── api/       AdonisJS control plane (React + Inertia + Vite dashboard)
│   └── worker/    Node.js evaluation worker (skeleton)
├── packages/
│   ├── shared/    Shared types and contracts
│   ├── execution/ ExecutionEnvironment abstraction (Local Docker / Cloudflare Sandbox)
│   ├── agents/    Agent harness abstraction (Codex / Claude Code)
│   └── graders/   Grader abstraction (static / API / state / browser)
└── turbo.json     Turborepo pipeline configuration
```

## Stack

- TypeScript end-to-end
- AdonisJS v7 for the application and control plane
- React + Inertia.js + Vite for the dashboard
- PostgreSQL for durable state (SQLite is used by default for local dev/tests)
- pnpm + Turborepo
- Vitest for tests in the worker and shared packages (Japa for AdonisJS tests)

## Getting started

Prerequisites: Node.js >= 24, pnpm >= 10.

```sh
pnpm install
pnpm dev
```

The AdonisJS app runs at http://localhost:3333.

## Commands

Run any of these from the repo root (via Turborepo across all packages):

```sh
pnpm build      # build all packages and apps
pnpm dev        # run all dev servers/watchers
pnpm lint       # lint everything
pnpm typecheck  # typecheck everything
pnpm test       # run all test suites
```

You can also target a single workspace, e.g.:

```sh
pnpm --filter api dev
pnpm --filter @api-agent-inspector/worker test
```

## Environment

- `apps/api/.env` — control plane configuration (copy from `apps/api/.env.example`)
- `DB_CONNECTION` — `sqlite` (default, local dev) or `pg` (PostgreSQL per the technical design)

## Architectural boundary

```
AdonisJS  = Control Plane  (auth, orgs, APIs, tasks, agents, evaluations, results, dashboard)
Cloudflare = Execution Plane (isolated sandboxes, command execution, artifacts)
Node.js worker = Evaluation orchestrator (harnesses, graders, evidence collection)
```

No product features are implemented yet — this repository is the initialized skeleton only.
