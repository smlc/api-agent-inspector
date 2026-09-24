# API Agent Readiness Platform — Technical Design

## Purpose

A TypeScript-based platform that measures whether autonomous coding agents can discover, integrate, test, and use an API to build a real working solution. It produces scores, evidence, failure classifications, and API/DX recommendations.

## Core model

```text
API → Environment → Tasks → Graders
```

Core entities:

```text
Organization, API, API Version, Environment, Task, Agent,
Agent Harness, Evaluation, Execution, Grader, Grader Run,
Evidence, Failure, Recommendation, Score
```

## Recommended stack

- TypeScript end-to-end
- AdonisJS for the application and control plane
- React + Inertia.js + Vite for the dashboard
- PostgreSQL for durable state
- pnpm; Turborepo as monorepo
- Vitest for tests
- Playwright for browser graders
- Cloudflare Workers and Cloudflare Sandbox SDK for isolated execution
- Cloudflare Queues for asynchronous jobs
- Durable Objects where per-run coordination is useful
- R2 for large logs, screenshots, traces, and artifacts

## Multitenancy

Single shared schema: every customer table carries a `tenant_id` (UUID FK to `tenants.id`, indexed). Tenants use a UUID primary key instead of the `public_id` nanoid convention. Isolation is enforced in the data layer, not per query: tenant-scoped Lucid models override static `query()` to append the tenant filter and stamp `tenant_id` on create, driven by an AsyncLocalStorage tenant context seeded from the session user via middleware. Scoped creates always require an active tenant context and reject a supplied `tenant_id` that differs from it; scoped queries without a context throw. Queue payloads carry only IDs; the worker will resolve tenant context explicitly when polling the outbox (outbox rows already carry `tenant_id`). Multi-membership workspaces can be layered on later without schema rework.

## Architectural boundary

```text
AdonisJS = Control Plane
Cloudflare = Execution Plane
```

AdonisJS owns authentication, organizations, APIs, tasks, agents, evaluations, results, recommendations, and the dashboard.

Cloudflare owns isolated execution environments, command execution, agent processes, browser/test execution, credentials, network policy, logs, and artifact collection.

## High-level architecture

```text
React Dashboard
      │
      ▼
AdonisJS Control Plane ───── PostgreSQL
      │
      │ queue message: { evaluationId, runId, attempt }
      ▼
Node.js Evaluation Worker
      │
      ├── Evaluation Orchestrator
      ├── Agent Harness
      ├── Grader Runner
      └── Evidence Collector
      │
      ▼
Cloudflare Execution API / Sandbox Worker
      │
      ▼
Isolated Coding-Agent Sandbox
      │
      ▼
Customer API Sandbox
```

## Evaluation Worker decision

For the MVP, use a **separate Node.js Evaluation Worker** rather than putting long-running agent execution inside AdonisJS or immediately forcing it into a Cloudflare Worker.

Reasons:

- Long-running evaluations do not block web requests
- Easier access to Node.js child processes and agent CLIs
- Easier Codex/Claude Code integration
- Easier local debugging
- Clear separation between product state and execution
- The worker can later be replaced or moved without changing the domain model

The Evaluation Worker should depend on interfaces, not on Cloudflare-specific APIs.

## Execution abstraction

```ts
export interface ExecutionEnvironment {
  create(input: CreateEnvironmentInput): Promise<EnvironmentHandle>
  writeFile(environment: EnvironmentHandle, path: string, content: string | Uint8Array): Promise<void>
  readFile(environment: EnvironmentHandle, path: string): Promise<Uint8Array>
  exec(environment: EnvironmentHandle, command: string, options?: ExecOptions): Promise<ExecResult>
  collectArtifacts(environment: EnvironmentHandle, paths: string[]): Promise<Artifact[]>
  destroy(environment: EnvironmentHandle): Promise<void>
}
```

Implementations:

```text
ExecutionEnvironment
├── LocalDockerProvider
└── CloudflareSandboxProvider
```

The local provider supports development and debugging. The Cloudflare provider supports production isolation and scalable remote execution.

## Cloudflare Sandbox responsibilities

The Cloudflare-specific adapter should encapsulate the Sandbox SDK and provide:

- Sandbox creation/acquisition
- File upload and download
- Command execution
- Agent launch
- Test execution
- Browser execution when required
- Log collection
- Screenshot and artifact collection
- Cleanup on success, failure, timeout, and cancellation

Treat the sandbox as ephemeral execution state. PostgreSQL is the source of truth. Copy important logs and artifacts out before teardown.

## Two-environment model

Each evaluation logically has:

1. **Coding-agent environment** — repository, task instructions, runtime, dependencies, agent CLI, terminal, tests, and optional browser.
2. **Customer API environment** — API sandbox, credentials, fixtures, webhook events, and test state.

```text
Coding-agent sandbox ───────► Customer API sandbox
       │                             │
       └── code, tests, logs          └── API state, webhooks, fixtures
```

Credentials must be evaluation-scoped, injected securely, redacted from logs, and restricted by network policy. Prefer short-lived credentials or a credential proxy where practical.

## Agent harness abstraction

```ts
export interface AgentHarness {
  run(input: AgentRunInput): Promise<AgentRunResult>
}
```

Initial adapters:

```text
AgentHarness
├── CodexHarness
└── ClaudeCodeHarness
```

A harness adapter owns agent startup, working directory, permissions, timeout, stdout/stderr, exit code, usage metadata, and generated artifacts.

For fair comparison, keep the following constant:

```text
API version
Documentation version
SDK version
Repository
Task instructions
Credentials
Runtime
Network policy
Graders
Timeout
Resource limits
```

## Evaluation lifecycle

```text
queued
  ↓
provisioning
  ↓
running
  ↓
grading
  ↓
collecting_evidence
  ↓
completed
```

Failure states include `failed`, `timed_out`, and `cancelled`.

Detailed flow:

1. Provider selects an API, tasks, and agents
2. AdonisJS creates evaluation and run records
3. AdonisJS enqueues a job
4. Evaluation Worker claims the job
5. Worker provisions the coding-agent environment
6. Worker provisions credentials and API access
7. Worker writes task instructions
8. Worker launches the agent
9. Agent explores documentation/API and writes code
10. Agent runs commands and tests
11. Agent interacts with the customer API sandbox
12. Worker runs graders
13. Worker collects logs, screenshots, traces, and files
14. Worker classifies failures
15. Worker calculates the score
16. Worker generates recommendations
17. Worker persists results
18. Worker publishes completion status
19. Worker destroys/releases the sandbox

## Queue design

The HTTP request must not run an evaluation synchronously.

```http
POST /evaluations
```

Response:

```json
{
  "id": "evaluation_123",
  "status": "queued"
}
```

Queue message:

```json
{
  "evaluationId": "evaluation_123",
  "runId": "run_456",
  "attempt": 1
}
```

Send IDs rather than full configuration. The worker reloads current state from PostgreSQL.

The worker must be retry-safe and idempotent:

- Unique run IDs
- Attempt numbers
- Lease/claim mechanism
- Explicit state transitions
- Duplicate-result protection
- Cleanup in `finally`
- Retry infrastructure failures, not ordinary deterministic task failures

## Internal execution API

These are application-owned internal routes, not Cloudflare-native routes:

```text
POST   /internal/sandboxes
GET    /internal/sandboxes/:id
DELETE /internal/sandboxes/:id
POST   /internal/sandboxes/:id/files
GET    /internal/sandboxes/:id/files/:path
POST   /internal/sandboxes/:id/exec
POST   /internal/sandboxes/:id/agent
POST   /internal/sandboxes/:id/artifacts
```

Secure them with service-to-service authentication, evaluation-scoped authorization, request IDs, audit logs, rate limits, path validation, and command timeouts.

## Grading architecture

```ts
export interface Grader {
  run(input: GraderInput): Promise<GraderResult>
}
```

Grader types:

- **Static graders** — SDK/version checks, deprecated endpoints, required files, dependencies, configuration, secret handling.
- **API graders** — call the API and verify responses.
- **State graders** — verify resulting provider/database state.
- **Browser graders** — use Playwright for UI workflows.

Every result should include:

- Pass/fail/partial status
- Expected behaviour
- Observed behaviour
- Structured values
- Duration
- Failure category
- Evidence references
- Human-readable explanation

Prefer deterministic graders. LLM judging may summarize evidence later, but must not be the source of truth for pass/fail decisions.

## Evidence model

Evidence is first-class:

```text
Evaluation Run
├── repository snapshot
├── terminal logs
├── API requests/responses
├── screenshots
├── browser traces
├── test output
├── database/API state
└── agent messages
```

Evidence should be immutable after collection, timestamped, linked to one run, redacted, and stored in object storage when large.

## Failure taxonomy

```text
Documentation
├── discoverability
├── ambiguity
├── conflicting_examples
└── missing_examples

API
├── versioning
├── deprecated_endpoints
├── confusing_contracts
└── inconsistent_behaviour

SDK
├── discoverability
├── installation
├── stale_sdk
└── api_mismatch

Authentication
├── onboarding
├── credentials
└── environment_configuration

Sandbox
├── availability
├── missing_capabilities
├── data_setup
└── difficult_reset

Testing
├── missing_fixtures
├── missing_test_events
├── difficult_verification
└── poor_local_workflow

Runtime
├── error_handling
├── retry_behaviour
├── webhook_behaviour
└── state_consistency

Agent / infrastructure
├── timeout
├── permission_denied
├── dependency_installation
├── network_failure
└── harness_failure
```

Always distinguish API/DX weakness from agent weakness, environment weakness, infrastructure failure, and grader failure.

## Scoring

Expose an Agent Readiness Score, but keep the exact formula configurable/TBD initially.

Potential dimensions:

- Documentation discoverability
- API correctness
- SDK experience
- Sandbox quality
- Testing experience
- Error recoverability
- End-to-end integration success

The score must be based on actual task outcomes, task difficulty, grader results, partial-success rules, and evaluation validity. Do not present an invalid score when infrastructure failures prevent a fair evaluation.

## Recommendations engine

Start with rule-based recommendations derived from repeated evidence.

Each recommendation should contain:

- Title
- Priority
- Failure category
- Observed evidence
- Impacted tasks
- Suggested action
- Confidence
- Recurrence information
- Whether a later evaluation resolved the issue

Example:

```text
Observation:
4/10 agents used a deprecated endpoint.

Recommendation:
Remove deprecated examples from the primary documentation path
and explicitly identify the current API version in the integration guide.
```

## MVP scope

Provider workflow:

1. Add an API
2. Configure documentation and sandbox access
3. Select approximately five benchmark tasks
4. Select two agent harnesses
5. Run an evaluation
6. View task results and evidence
7. View score and failure categories
8. View recommendations
9. Re-run after changes

Initial execution:

- Node.js Evaluation Worker
- Cloudflare Sandbox provider
- PostgreSQL persistence
- Queue-based asynchronous execution
- Polling-based dashboard updates
- One coding-agent sandbox per run
- One customer API sandbox configuration

Do not initially build:

- Huge agent leaderboard
- Generic benchmark marketplace
- Automatic documentation rewriting
- LLM judging as the foundation
- Hundreds of tasks per API
- Every coding-agent harness
- Complex live-streaming UI
- Full CI/CD integration
- Public compatibility badges

## Dashboard MVP

Provide:

- API list and latest score
- Score by agent
- Score by task
- Evaluation status
- Grader results
- Evidence links
- Logs and screenshots
- Failure classifications
- Recommendations
- Historical rerun comparison

Start with polling:

```http
GET /evaluations/:id
GET /evaluations/:id/runs
```

Add SSE/WebSockets later if live execution output becomes important.

## Reliability and security

Reliability:

- Timeouts for every execution
- Cleanup in every terminal state
- Retryable queue messages
- Idempotent worker operations
- Explicit state transitions
- Preservation of partial results
- Log collection on failure
- Separation of infrastructure and task failures

Security:

- Never expose customer secrets to the frontend
- Never put secrets in task instructions or repositories
- Use evaluation-scoped credentials
- Redact secrets from logs and artifacts
- Restrict outbound network access
- Validate file paths
- Restrict command execution
- Authenticate internal APIs
- Apply retention policies
- Audit sensitive operations

## Development phases

### Phase 1 — Local vertical slice

AdonisJS, PostgreSQL, Node.js worker, LocalDockerProvider, one sample API, one task, one harness, static/API graders, and evidence persistence.

Goal: run one complete evaluation locally.

### Phase 2 — Cloudflare execution

Cloudflare Sandbox provider, internal execution API, credential injection, artifact collection, cleanup, and network policy.

Goal: run the same evaluation remotely and in isolation.

### Phase 3 — Multiple agents and tasks

Second harness, five tasks, state graders, failure taxonomy, scoring, and dashboard.

Goal: compare two agents against the same API.

### Phase 4 — Recommendations and reruns

Rule-based recommendations, historical evaluations, score comparisons, rerun workflow, and regression detection.

Goal: show that API/DX changes improve agent success.

### Phase 5 — Continuous testing

CI integration, API/docs/SDK change triggers, scheduled evaluations, public badges, larger benchmark library, more harnesses, and optional LLM-assisted analysis.

## Open technical questions

- Which agent CLI versions and permissions are supported?
- How are agent traces and usage captured?
- Which workloads fit Cloudflare Sandbox constraints?
- How should browser execution be provisioned?
- How should long-running jobs be handled?
- Should Durable Objects coordinate individual runs?
- Does the customer provide a sandbox or do we provision one?
- How are fixtures and webhook events generated?
- How is sandbox state reset between runs?
- What makes an evaluation invalid?
- How should partial success and task difficulty affect scoring?
- How much evidence is needed before producing a recommendation?

## Final technical definition

> A TypeScript-based control plane that orchestrates reproducible coding-agent evaluations in isolated execution environments, runs deterministic outcome-based graders, stores evidence, and turns agent failures into actionable API developer-experience improvements.
