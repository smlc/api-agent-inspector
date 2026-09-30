# API Agent Inspector

A TypeScript-based platform that measures whether autonomous coding agents can discover, integrate, test, and use an API to build a real working solution.

See [`docs/api-agent-readiness-technical-design-updated.md`](./docs/api-agent-readiness-technical-design-updated.md) for the full technical design.

## Monorepo layout

```
.
├── apps/
│   ├── api/       AdonisJS control plane (React + Inertia + Vite dashboard)
│   └── worker/    Cloudflare Evaluation Worker (skeleton)
├── packages/
│   ├── shared/    Shared types and contracts
│   ├── execution/ ExecutionEnvironment abstraction (Local Docker / Cloudflare Sandbox)
│   ├── agents/    Agent harness abstraction (Codex / Claude Code)
│   └── graders/   Grader abstraction (static / API / state / browser)
└── turbo.json     Turborepo pipeline configuration
```

## Stack

- TypeScript end-to-end
- AdonisJS v7 for the control plane, deployed in a Cloudflare Container
- React + Inertia.js + Vite for the dashboard
- Neon PostgreSQL for durable state (SQLite is used by default for local development and tests)
- Cloudflare Workers for the separate evaluation orchestrator, with Hyperdrive access to Neon
- Cloudflare Queues for asynchronous run dispatch
- Cloudflare Sandbox for isolated agent execution and R2 for artifacts
- pnpm + Turborepo
- Vitest for tests in the worker and shared packages (Japa for AdonisJS tests)

## Getting started

Prerequisites: Node.js >= 24, pnpm >= 10, and Docker Desktop.

```sh
pnpm install
pnpm dev
```

`pnpm dev` starts local PostgreSQL, applies API migrations, serves the user API at `http://localhost:3333`, and opens Turbo's multiplexed view with three tiles: PostgreSQL logs, API, and Dispatch/Evaluation Workers. The Workers share one Wrangler dev session so they can use the local Queue. Wrangler simulates Queues and R2 locally; Hyperdrive connects directly to local PostgreSQL, so local pooling and caching are not exercised. Sandbox containers run through Docker. Coding-agent UI sessions should use `pnpm --filter api dev:portless` for a worktree-aware URL that avoids the user API port.

PostgreSQL data persists in a Docker volume. Reset it with `docker compose down --volumes`. Wrangler binding state is in `.wrangler/state`.

## Commands

Run from the repo root. Build, lint, typecheck, and test fan out through Turborepo:

```sh
pnpm build      # build all packages and apps
pnpm dev        # full local stack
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
- `DB_CONNECTION` — `pnpm dev` uses local PostgreSQL; tests can use SQLite; deployed environments use Neon PostgreSQL.
- Neon credentials and the scoped Cloudflare Queue API token are configured as backend secrets. Use Neon’s pooled endpoint for the AdonisJS runtime and a direct endpoint for migrations when required; the Evaluation Worker accesses Neon through Hyperdrive.

## Architectural boundary

```
AdonisJS Container = Control Plane (auth, orgs, APIs, tasks, agents, evaluations, results, recommendations, dashboard)
Neon PostgreSQL = Durable system of record
Cloudflare Queues = Run dispatch
Cloudflare Evaluation Worker = Orchestration (harnesses, graders, evidence collection)
Cloudflare Sandbox + R2 = Isolated execution + artifacts
```

The Evaluation Worker coordinates runs but does not launch agent CLIs locally. Agent processes execute through the `ExecutionEnvironment` adapter in Cloudflare Sandbox. Queue consumer invocations have a 15-minute limit; Cloudflare Workflows remain an option for longer evaluations.

No product features are implemented yet — this repository is the initialized skeleton only.
