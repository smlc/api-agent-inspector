---
name: production-impact
description: Use on a feature branch before merge, when a change touches migrations, wrangler bindings, the shared queue/dispatch contract, lease or fencing logic, or anything else that could degrade production — to answer "would this change, once merged and deployed, hurt production?" and produce a cited go / no-go verdict. Provides a deterministic prelude (diff classification, affected-resource resolution from the wrangler configs, heuristic rules) plus a failure-trajectory ledger. Not a code review, and not a substitute for the self-verification skill.
---

# Production Impact: will this change hurt production?

Tests, lint, and code review all inspect **the diff**. Nothing in them inspects
**the production system the diff is about to land on**. This skill does that, and
answers one question:

> Would this change, once merged and deployed, have a negative impact on production?

It explicitly does **not** check style, naming, test coverage, or architecture.
That is what lint, review, and the `self-verification` skill are for. Run those
too; this skill is additive.

Everything lives in this skill directory:

```
.opencode/skill/production-impact/
  SKILL.md              # this file
  scripts/
    impact.mjs          # check | resources | verdict
    selftest.mjs        # rule fixtures
    lib/
      prelude.mjs       # diff classification, resource resolution, heuristic rules
      shared.mjs        # git/file/formatting helpers
```

Scripts are plain Node ESM with no dependencies; run them with `node` from the
repo root.

## The verdict rule

Each trajectory ends in one of three states, and each state must be earned by evidence:

| State       | Requires                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `confirmed` | Proven against something real: a schema pattern that cannot round-trip, a binding the code still reads, a failing command you actually ran. |
| `plausible` | The causal chain is concrete, but at least one link is inferred. No local evidence settles it.                                              |
| `refuted`   | You checked and local evidence says it will not happen.                                                                                     |

Any `confirmed` trajectory is a **no-go**. `plausible` alone is **go with caution**.

```ts
export function deriveTrajectoryVerdict(
  trajectories: Trajectory[],
): "go" | "no-go" {
  return trajectories.some((t) => t.status === "confirmed") ? "no-go" : "go";
}
```

Be conservative. Never promote a trajectory to `confirmed` because it sounds
serious — only because you proved it.

## The loop: prelude → resolve → ledger → verdict

### 1. Prelude (deterministic, ~200ms, no model)

```sh
node .opencode/skill/production-impact/scripts/impact.mjs check
node .opencode/skill/production-impact/scripts/impact.mjs check --base origin/main
node .opencode/skill/production-impact/scripts/impact.mjs check --range main...HEAD
node .opencode/skill/production-impact/scripts/impact.mjs check --json      # machine-readable
node .opencode/skill/production-impact/scripts/impact.mjs check --staged
```

Untracked files are included by default — a brand-new migration is exactly the
change most likely to be unreviewed. Exit code is `0` unless you pass `--strict`
and a signal is confirmed.

If it reports **no production-reachable files**, stop and say so. That is a
complete answer, not a skipped check.

The prelude's own verdict is **not** your verdict. It only reports whether any
deterministic rule fired; the rest of the skill is the part that decides.

### 2. Resolve the affected resources

The prelude maps changed paths to the owners that can reach production. To go
deeper, use the graph, not a grep:

```sh
# Which consumers sit on the queue message shape
graphify query "evaluation run queue message shape" --budget 400

# Trace a real relationship (node names must match graph node labels;
# add --undirected when the edge direction is not the one you need)
graphify path "evaluationRunQueueMessageSchema" "queue_publisher.ts" --undirected
graphify explain "EvaluationRunRepository"
```

`graphify query` returns a scoped subgraph and truncates to its token budget —
raise `--budget` or narrow the question rather than re-running blindly. If
`graphify-out/graph.json` is missing or stale, run `graphify update .` (AST-only,
no API cost) before trusting a "nothing depends on this" answer.

The production surface is small and declared, so treat these as authoritative:

| Owner                  | Resources                                                                                                                                         |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/worker`          | `RUN_SANDBOXES` (DO), `HYPERDRIVE`, `EVIDENCE_BUCKET` (R2), `api-inspector-evaluations` (consumer), `DISPATCH_WORKER` (service), cron `* * * * *` |
| `apps/dispatch-worker` | `EVALUATION_RUNS_QUEUE` (producer)                                                                                                                |
| `apps/api`             | Neon PostgreSQL (system of record), `/internal/dispatch`                                                                                          |
| `packages/shared`      | queue message shape, dispatch request shape, status unions                                                                                        |

Two structural facts that shape almost every trajectory in this repo:

- **Commit and publish are not atomic.** The control plane commits to Neon, then
  dispatches. There is no CDC, `LISTEN`/`NOTIFY`, outbox relay, or polling. A
  committed-but-undispatched run is recovered only by client retry or manual
  redispatch.
- **`wrangler.jsonc` pins account-specific values** — the Hyperdrive id, the R2
  bucket, the queue, the service binding. They must change when targeting another
  account, and nothing enforces it.

### 3. Build the trajectory ledger

For each plausible failure mode, write one trajectory: **trigger → changed code →
observable production degradation**, with every link carrying a citation
(`file:line`, a command you ran and its output, a config key, a graph edge).

Write the ledger to `trajectories.json` and let the script derive the verdict so
the arithmetic is never done by hand:

```json
{
  "telemetryNote": "No production telemetry was consulted. `wrangler tail` requires a deployed worker, so the class of risk was established but its magnitude was not.",
  "trajectories": [
    {
      "id": "pg-only-migration",
      "status": "confirmed",
      "trigger": "Worker queries fencing_token on a database where migration 1790866513002 never applied",
      "chain": [
        {
          "link": "migration returns early unless driver is pg",
          "citation": {
            "file": "apps/api/database/migrations/1790866513002_add_run_claim_columns.ts",
            "line": 8
          }
        },
        {
          "link": "local dev is sqlite by default, so local runs never exercise this",
          "citation": { "file": "apps/api/.env.example", "line": 16 }
        },
        {
          "link": "claim() CAS on fencing_token would throw on a fresh sqlite database",
          "citation": {
            "file": "apps/worker/src/adapters/neon/postgres_evaluation_run_repository.ts",
            "line": 183
          }
        }
      ]
    }
  ]
}
```

```sh
node .opencode/skill/production-impact/scripts/impact.mjs verdict trajectories.json
```

The command rejects uncited trajectories and warns when `telemetryNote` is
missing. It will also tell you that an **empty ledger is not a pass**.

### 4. Report

One of three shapes, then stop:

- **no-go** — name the confirmed trajectories, the evidence, and what would make
  it safe.
- **go, with caution** — list the plausible trajectories and what would confirm them.
- **go** — say what you checked and what you could not.

Keep the verdict honest about its weakest link. A `plausible` finding you could
not confirm is worth reporting _as plausible_.

## Rules the prelude enforces

All of these are deterministic and cite `file:line`.

| Rule                                 | Fires when                                                                                                     |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `migration-alter-table`              | `alterTable` on a table — knex-sqlite implements it as a full table recreation, which breaks referencing FKs   |
| `migration-not-null-without-default` | NOT NULL added inside `alterTable` with no `defaultTo` (correct inside `createTable`, so not flagged there)    |
| `migration-env-divergent`            | A migration branches on the driver, so local sqlite and Neon get different schemas                             |
| `migration-raw-ddl`                  | Non-idempotent raw DDL that cannot be re-run after a partial apply                                             |
| `migration-drop-column`              | A dropped column a deployed worker may still read                                                              |
| `index-not-concurrent`               | `CREATE INDEX` without `CONCURRENTLY` (also unusable inside AdonisJS's transaction, so it needs a quiet table) |
| `contract-consumer-drift`            | `packages/shared` changed without all three consumers                                                          |
| `binding-removed-still-read`         | A wrangler binding removed while source still references it                                                    |
| `env-key-not-wired`                  | A key read but absent from `turbo.json` `passThroughEnv` and `.env.example`                                    |
| `schema-generated-file-edited`       | `database/schema.ts` changed with no migration behind it                                                       |
| `dispatch-path-changed-alone`        | Dispatch service changed without the controller that surfaces the 502                                          |
| `lease-change-without-test`          | Lease/claim/fencing code changed with no test in the diff                                                      |

Add a rule when you find a failure mode the prelude misses, and add a case for it:

```sh
node .opencode/skill/production-impact/scripts/selftest.mjs
```

Each case writes a fixture migration, asserts which rules fire, and cleans up.
Rules that are easy to get wrong (the `createTable` vs `alterTable` distinction,
idempotency guards, driver conditionals) should have a case that proves they do
**not** fire on the safe shape — otherwise the false-positive rate only grows.

## Known limits — state these, do not paper over them

This is the honest part, and reporting around it is worse than useless.

- **No production telemetry.** `wrangler tail` only works on a _deployed_
  worker, and there is no metrics series to read. So the skill can confirm a
  failure **class** but never its **magnitude**. "Adds a write lock" is
  confirmable; "will block 38 writes/s" is not.
- **No deploy ordering enforcement.** `apps/api` has no deploy script. Nothing
  stops a schema change from landing after a worker that needs it.
- **No knowledge of what is currently deployed.** The prelude reasons about the
  working tree and the base branch. It cannot see the running version, so
  "the deployed worker still reads this" is always `plausible`, never
  `confirmed`.
- **`Idempotency-Key` is documented but unimplemented.** Client retry dedup on
  evaluation creation does not exist yet, so the documented recovery path for the
  non-atomic dispatch gap is weaker in practice than in the design doc.
- **The pre-production `alterTable` rule is a repo convention, not a universal
  law.** It exists because AGENTS.md forbids it here (knex-sqlite + SQLite
  round-tripping). Once the control plane is Postgres-only, revisit it rather
  than treating it as permanent.

If any of these limits decide the outcome, say so in the verdict. A "no-go"
that rests on the class of risk and a "go" that rests on unverified magnitude
are both fine — as long as the reader knows which one they are looking at.

## Budget

Target under 3 minutes, the same ceiling Polylane runs under in a required CI
step. The prelude is ~200ms; the rest is one model turn. If you are spending
many steps re-reading files the prelude already cited, you have drifted — cite
the `file:line` from the prelude output instead.
