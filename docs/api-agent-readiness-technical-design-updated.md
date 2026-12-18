# API Agent Readiness Platform — Technical Design

> **Direction changed 2026-12-17 — observation-first.** Grading, scoring, failure taxonomy, and the recommendations engine are out of scope; the product presents recorded agent activity. Sections marked "Superseded" below are kept as history. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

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
- AdonisJS for the application and control plane, deployed as a Node.js application on Railway, built from `apps/api/Dockerfile`
- React + Inertia.js + Vite for the dashboard
- Neon PostgreSQL for durable state; D1 is not used
- pnpm; Turborepo as monorepo
- Vitest for tests
- Playwright for browser graders
- Cloudflare Workers for the Evaluation Worker orchestration runtime
- Cloudflare Sandbox SDK for isolated agent execution
- Cloudflare Queues for asynchronous jobs
- Durable Objects where per-run coordination is useful
- R2 for large logs, screenshots, traces, and artifacts

## Multitenancy

Single shared schema: every customer table carries a `tenant_id` (UUID FK to `tenants.id`, indexed). Tenants use a UUID primary key instead of the `public_id` nanoid convention. Isolation is enforced in the data layer, not per query: tenant-scoped Lucid models override static `query()` to append the tenant filter and stamp `tenant_id` on create, driven by an AsyncLocalStorage tenant context seeded from the session user via middleware. Scoped creates always require an active tenant context and reject a supplied `tenant_id` that differs from it; scoped queries without a context throw. Queue messages carry the short public evaluation/run IDs for customer-facing references and correlation, plus the run's internal database ID and tenant UUID for direct tenant-scoped lookup. The worker establishes tenant context from the message, then validates all identifiers and the run-to-evaluation relationship against Neon before claiming work. This avoids a bootstrap lookup to discover the run ID and tenant, but the worker still loads the configuration snapshot and claims the run in Neon. Multi-membership workspaces can be layered on later without schema rework.

## Architectural boundary

```text
AdonisJS on Railway = Control Plane
Dispatch Worker in Cloudflare Workers = Queue ingress (producer)
Evaluation Worker in Cloudflare Workers = Orchestrator (queue consumer)
Neon PostgreSQL = Durable system of record
Cloudflare Queues = Run dispatch
Cloudflare Sandbox = Isolated execution
R2 = Evidence and artifact storage
```

AdonisJS owns authentication, organizations, APIs, tasks, agents, evaluations, results, recommendations, and the dashboard. It runs as a standard Node.js application in a Railway service built from `apps/api/Dockerfile`, and connects to Neon through a pooled runtime endpoint and a direct migration endpoint.

Run traffic is carried by two Cloudflare Workers. The **Dispatch Worker** is queue ingress: Cloudflare Queues accepts HTTP publishes, but the design keeps a Worker in front of the Queue so the control plane holds no Queues API token. It exposes one authenticated internal dispatch endpoint and publishes to the Queue through its binding. The **Evaluation Worker** runs in the Cloudflare Workers runtime and owns orchestration, harnesses, graders, evidence collection, and scoring. It is the push-based Queue consumer — queue-only, with no public HTTP surface — and uses Cloudflare Sandbox for agent CLI execution; R2 stores large artifacts. Neon PostgreSQL is the durable source of truth for control-plane and evaluation state.

## High-level architecture

```text
React Dashboard
      │
      ▼
AdonisJS Container ───────── Neon PostgreSQL
      │
      │ after Neon commit: POST /internal/dispatch { evaluationId, tenantId, runs[] }
      ▼
Dispatch Worker (queue ingress, producer)
      │
      │ sendBatch: { evaluationId, tenantId, runId, runInternalId, attempt } per run
      ▼
Cloudflare Queue
      │
      ▼
Cloudflare Evaluation Worker (queue consumer) ──── Neon PostgreSQL
      │
      ├── Evaluation Orchestrator
      ├── Agent Harness
      ├── Grader Runner
      └── Evidence Collector
      │
      ▼
Cloudflare Sandbox SDK / isolated Container
      │
      ▼
Isolated Coding-Agent Sandbox
      │
      ▼
Customer API Sandbox
```

## Evaluation Worker decision

For the MVP, use a **separate Cloudflare Evaluation Worker** rather than putting evaluation orchestration inside AdonisJS. The Workers runtime provides Node.js compatibility for orchestration libraries, but it is not a full Node.js process runtime. Agent CLI processes run inside the isolated Cloudflare Sandbox through `ExecutionEnvironment`; the Worker does not launch them with `child_process`.

Reasons:

- Long-running evaluations do not block web requests
- Cloudflare Sandbox runs agent CLIs in a full Linux environment while the Worker coordinates each run
- Easier Codex/Claude Code integration
- Easier local debugging
- Clear separation between product state and execution
- The worker can later be replaced or moved without changing the domain model

The evaluation orchestration core should depend on interfaces, not on Cloudflare-specific APIs. Keep Queue, Hyperdrive, and Sandbox bindings in the Cloudflare Worker entrypoint and adapters. Add a Workflow binding if durable orchestration is selected for runs that can exceed the Queue consumer limit.

## Execution abstraction

```ts
export interface ExecutionEnvironment {
  create(input: CreateEnvironmentInput): Promise<EnvironmentHandle>;
  writeFile(
    environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void>;
  readFile(environment: EnvironmentHandle, path: string): Promise<Uint8Array>;
  exec(
    environment: EnvironmentHandle,
    command: string,
    options?: ExecOptions,
  ): Promise<ExecResult>;
  collectArtifacts(
    environment: EnvironmentHandle,
    paths: string[],
  ): Promise<Artifact[]>;
  destroy(environment: EnvironmentHandle): Promise<void>;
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

Treat the sandbox as ephemeral execution state. Neon PostgreSQL is the source of truth. Copy important logs and artifacts to R2 before teardown.

## Sandbox image and per-run input parameterization

Sandboxes are pinned rather than fetched at run time, so every input is classified into one of three tiers. Runs may reach the network by default, but anything an agent fetches live is outside the pin and weakens reproducibility.

1. **Baked into the image at deploy time.** `wrangler.jsonc` named images use
   `build_vars` to fill Dockerfile `ARG` placeholders: the base runtime
   (`GO_VERSION`), the pinned agent CLI versions, and system tooling. Wrangler
   builds each named image once per deploy from the base image plus
   `cloudflare/sandbox` shim; images cannot be rebuilt per run. The Durable Object
   selects an image via `container.images.<name>` under the `durable_object`
   scheduling policy; the MVP ships a single `workspace` image, and additional
   runtimes are added as further named images (e.g. `workspace-go-1_24`) only if
   the runtime matrix grows. The model is never installed in the image; only the
   agent CLI is.
2. **Materialized per run by the Worker.** The Worker has network/R2 access, so
   it resolves target-pinned artifacts — the API SDK under test (`sdk`), the task
   repository fixture and its dependencies, and rendered task instructions — and
   writes them into the sandbox via `writeFile`, installing offline or using
   vendored dependencies. The sandbox never reaches a package registry.
3. **Runtime environment only.** Model ID, AI Gateway base URL, and credentials
   are passed as environment variables, except credentials, which the egress gateway
   attaches (see "Credential injection"); nothing is installed.

`build_vars` and the `packages/shared` runtime pin cannot import each other, so a
test asserts the deployed `build_vars` agree with the execution image pins
(`packages/execution` `SANDBOX_IMAGE_PINS`), and the image build itself asserts the
installed Go, Node, and agent CLI versions match those build args. The run-time
fail-closed comparison — the installed runtime against the persisted run manifest's
`execution.runtime` pin — is performed by run orchestration (PRO-42) through
`sandboxRuntimeMatchesPin` before a run starts.

### Sandbox resource limits and egress enforcement

`execution.resourceLimits` and `execution.networkPolicy` are enforced when the
Container starts, not merely recorded. The **default policy allows all egress**:
the control plane creates evaluations with `allowInternet: true` and an empty
allowlist, so an agent can reach any host it needs (model gateway, documentation,
package registries). This is a product decision: an evaluation should reproduce the
network conditions a real developer works under, so restriction is never the
default. Restricting egress is an explicit opt-in: setting
`allowInternet: false` with a non-empty `allowedHosts` switches the sandbox to a
deny-by-default allowlist.

- **Instance size.** `packages/execution` stays provider-neutral: it validates the
  requested vCPU, memory, and disk (`assertSandboxResourceRequest`) and asks the
  port whether they fit (`ExecutionEnvironment.assertResourceLimitsSupported`).
  The Cloudflare adapter owns the instance ladder and maps limits to the smallest
  Container instance that fits, floored at `standard-1` (the workspace image is
  larger than a `lite` disk) in `apps/worker/src/adapters/cloudflare/sandbox_instance.ts`.
  Invalid values and limits above `standard-4` fail the attempt as a
  `configuration` failure (`specification_resource_limits_unsupported`) before
  provisioning.
- **Internet.** `networkPolicy.allowInternet` maps to `container.start({ enableInternet })`.
  `true` gives the container full egress; credential and allowed hosts are still
  intercepted per host, and a catch-all `interceptOutboundHttps("*", …)` intercept
  routes the remaining HTTPS traffic through the gateway for recording (PRO-72).
  The gateway is not a security boundary in this mode — egress is unrestricted by
  policy — it only observes. `false` starts the container without internet, so
  only intercepted hosts are reachable.
- **Egress recording (PRO-72).** The gateway classifies every intercepted request
  before reading any body: `target_api` (`api_connection` credential hosts, checked
  first) is recorded in full — method, path, status, duration, capped text
  request/response snippets, redacted with the gateway's own credential values;
  headers are never recorded. `model_provider` hosts (`agent_profile` credentials)
  are excluded entirely. Known registry/devtool hosts (package registries,
  distribution endpoints, `git/`/npm/pip-style clients) are proxied but ignored —
  never cloned or recorded, so install bursts cost nothing. Everything else is
  `external` research traffic (docs, blogs, search the agent found itself),
  recorded metadata-only with query values masked, so evidence shows the agent
  consulted a source without storing arbitrary bodies or URLs. Records are
  appended to sandbox Durable Object storage behind the
  `ExecutionEnvironment.readEgressRecords` port, with per-category count caps and a
  total-bytes cap; recorder failure logs a diagnostic and never fails the proxied
  request. Recording itself runs in `waitUntil` after the response is returned (with
  a timeout on the storage call), so snippet reads and storage writes never delay
  response headers to the agent; clones are only made for text-like bodies, so
  binary transfers are never buffered by an unread tee branch. Redaction runs on
  the full read text before byte truncation (with a secret-length holdback at the
  cut), and percent-encoded credential forms are redacted too. Target-API paths keep their query except credential-looking
  keys (`api_key`, `token`, `signature`, …), whose values are masked. The
  orchestrator drains the sink during evidence collection (sandbox still alive):
  `target_api` records populate `observedEvidence.apiInteractions`, `external`
  records go to a separate `logs/egress.json` artifact. The drain happens once and
  is cached on the attempt, so a failure-path evidence rebuild reuses the same
  records; cap drops are counted during drain and surfaced as an
  `apiInteractions` `collection_failed` artifact diagnostic plus `dropped*` counts
  in `logs/egress.json`, never as silently complete evidence. Body snippets are
  read from `clone()`s through a bounded reader (byte cap, per-read deadline,
  fatal UTF-8 decoding with incomplete-sequence trim at the cut, truncation
  marker); the original request/response streams pass through untouched. HTTPS/TCP
  only — plain HTTP, HTTP/3, and DNS bypass interception, so coverage is "most,"
  not literally all, egress. The drain runs before grading, so grader-originated
  egress is not recorded; if a host were somehow both an `api_connection` and an
  `agent_profile` host, the target-API classification takes precedence. In
  `allowInternet` mode the catch-all registration and CA-trust step are
  best-effort (a logged diagnostic degrades recording instead of failing the run),
  while credential/allowlist hosts remain strict.
- **Host allowlist (opt-in restriction).** When `allowInternet` is `false` and
  `allowedHosts` is non-empty, the policy is enforced deny-by-default by
  registering `container.interceptOutboundHttps(host, SandboxEgressGateway)` for
  each host before the container starts (no catch-all in this mode). The
  `SandboxEgressGateway` Worker entrypoint re-checks the destination hostname
  before proxying, and allowed hosts must be bare hostnames (no scheme, path, or
  wildcard). The runtime CA at
  `/etc/cloudflare/certs/cloudflare-containers-ca.crt` is installed into the
  system trust store so `curl`/Go trust intercepted TLS, and the image sets
  `NODE_EXTRA_CA_CERTS` to the system bundle so Node-based agents do too.
- **Credential injection.** Evaluation credentials are attached by the egress
  gateway, not written into the sandbox. The run snapshot records a secret-free
  `outbound_header` target (`host`, `header`, optional `prefix`); the orchestrator
  resolves those targets before the container starts so the DO can intercept the
  host and trust the runtime CA, and the credential provider later supplies only
  the value. The value lives in Durable Object storage and in the gateway's
  loopback props, never in the container. The control plane maps the declared auth
  method to a header (`bearer_token` → `Authorization: Bearer`, `api_key` →
  `X-API-Key`, `basic_auth` → `Authorization: Basic`). Revocation deletes the
  stored value and re-registers the intercept without it. `outbound_header` is the
  only injection kind: environment-variable and file injection were removed, so no
  secret reaches the sandbox exec environment, the filesystem, or a container
  process.
- **Missing policy.** The orchestrator always passes an explicit policy; at the
  adapter boundary an omitted `allowInternet` is treated as restricted, so a
  caller that forgets the field cannot silently open egress.

## Two-environment model

Each evaluation logically has:

1. **Coding-agent environment** — repository, task instructions, runtime, dependencies, agent CLI, terminal, tests, and optional browser.
2. **Customer API environment** — API sandbox, credentials, fixtures, webhook events, and test state.

```text
Coding-agent sandbox ───────► Customer API sandbox
       │                             │
       └── code, tests, logs          └── API state, webhooks, fixtures
```

Credentials must be evaluation-scoped, injected securely, redacted from logs, and restricted by network policy. Prefer short-lived credentials or a credential proxy where practical. Where the credential is only needed for outbound API calls, the egress gateway attaches it outside the sandbox (see "Credential injection" below), so the workload never holds the secret.

## Agent harness abstraction

```ts
export interface AgentHarness {
  run(input: AgentRunInput): Promise<AgentRunResult>;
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
2. AdonisJS commits evaluation, run records, and configuration snapshots to Neon PostgreSQL
3. After commit, AdonisJS sends one dispatch request per evaluation to the Dispatch Worker, which publishes one run message per run to Cloudflare Queues; AdonisJS waits for acceptance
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

The HTTP request must not run an evaluation synchronously. AdonisJS creates the evaluation and its run records in a Neon PostgreSQL transaction, with runs initially marked `queued`. After the transaction commits, AdonisJS sends a single dispatch request per evaluation to the Dispatch Worker's authenticated internal endpoint (`POST /internal/dispatch`), carrying `{evaluationId, tenantId, runs: [{runId, runInternalId, attempt}]}` and nothing else. `evaluationId` and `runId` are compact public IDs; `runInternalId` is the database primary key used for direct lookup, and `tenantId` supplies tenant context. The Dispatch Worker is the ingress so the control plane holds no Queues API token: it validates the service token and publishes one Queue message per run through `sendBatch()` (up to 100 messages per call; each send resolves only after the Queue accepts the message), copying the evaluation ID, tenant ID, and run identifiers into the message, then returns a single acceptance confirmation. AdonisJS waits for that confirmation before returning `202 Accepted`. Store the shared dispatch service token as a backend secret in both the AdonisJS api service on Railway and the Dispatch Worker.

The Dispatch Worker uses the `EVALUATION_RUNS_QUEUE` producer binding for the `api-inspector-evaluations` Cloudflare Queue.

The Dispatch Worker and the Evaluation Worker are separate deployables. The Evaluation Worker is queue-only, with no public HTTP surface: the only internet-facing internal endpoint in the dispatch path is the Dispatch Worker's single route. This keeps orchestration code unexposed and lets ingress (static after week one) and orchestration (constantly evolving) deploy on independent cadences. The dispatch payload contract lives in `packages/shared` so the control plane, Dispatch Worker, and Evaluation Worker cannot drift.

```http
POST /evaluations
```

Response:

```json
{
  "id": "eval_ZsIylPM6qgM",
  "status": "queued"
}
```

Queue message:

```json
{
  "evaluationId": "eval_ZsIylPM6qgM",
  "tenantId": "9b3b41a3-7859-4ea4-9c69-7e53bd1c3810",
  "runId": "run_Qv8IylPM6qgM",
  "runInternalId": 123,
  "attempt": 1
}
```

The Cloudflare Evaluation Worker is the push-based Cloudflare Queue consumer. It is queue-only — no public HTTP surface — and runs orchestration code in the Workers runtime, invoking agent CLI processes only through the Cloudflare Sandbox execution adapter.

Messages carry public IDs plus the internal run ID and tenant UUID, not full configuration or credentials. The worker uses `tenantId` to establish tenant context and `runInternalId` for direct lookup, then verifies that `runId`, `evaluationId`, and the tenant match the persisted run and its parent evaluation. It loads the configuration snapshot and claims the run from Neon PostgreSQL. The internal ID is confined to the authenticated backend dispatch/queue path; public IDs remain the customer-facing resource references.

### Queue dispatch sequence

```mermaid
sequenceDiagram
    autonumber
    actor Client
    participant API as AdonisJS Container
    participant Neon as Neon PostgreSQL
    participant Dispatch as Dispatch Worker
    participant Queue as Cloudflare Queue
    participant Worker as Cloudflare Evaluation Worker
    participant Sandbox as Cloudflare Sandbox
    participant R2 as R2

    Client->>API: POST /evaluations + Idempotency-Key
    API->>Neon: BEGIN; create evaluation, runs, and config snapshots
    Neon-->>API: COMMIT
    API->>Dispatch: POST /internal/dispatch {evaluationId, tenantId, runs[]}
    Dispatch->>Queue: sendBatch {evaluationId, tenantId, runId, runInternalId, attempt} per run
    alt All run messages accepted
        Queue-->>Dispatch: Acceptance
        Dispatch-->>API: Acceptance confirmation
        API-->>Client: 202 Accepted
    else Dispatch failure or acknowledgement timeout
        Dispatch--xAPI: Failure or ambiguous outcome
        API-->>Client: Retryable error
        Note over Neon,Queue: Committed runs remain queued; some messages may already be accepted
        Note over Client,API: Retry with the same idempotency key or manually redispatch
    end
    Queue-->>Worker: Deliver accepted run message
    Worker->>Neon: Verify IDs and atomically load run snapshot + claim lease
    Neon-->>Worker: Run snapshot and claim result
    Worker->>Sandbox: Provision environment and execute agent
    Sandbox-->>Worker: Results and artifacts
    Worker->>R2: Store large artifacts
    Worker->>Neon: Persist status, attempt, and grader results
    Worker->>Sandbox: Destroy environment in finally
```

Database commit and Queue publication are not atomic. This MVP does not use CDC, `LISTEN`/`NOTIFY`, a transactional outbox, an outbox relay, or database polling. If AdonisJS fails after committing a run but before the Queue accepts its message — either HTTP hop to the Dispatch Worker or the binding send — the run can remain queued without a message; recovery is an idempotent client retry or manual redispatch. If the Queue accepted a message but the acceptance confirmation was lost, retries can publish duplicates. Worker claims and result writes must make duplicate messages safe.

The control plane uses an idempotency key for evaluation creation and returns `202 Accepted` only after all messages for the created runs have been accepted by Queue. A failed or ambiguous publish can be retried with the same idempotency key without creating duplicate evaluation/run records.

The worker must be retry-safe and idempotent:

- Unique run IDs
- Attempt numbers
- Lease/claim mechanism
- Explicit state transitions
- Duplicate-result protection
- Cleanup in `finally`
- Retry infrastructure failures, not ordinary deterministic task failures

### Run claims, leases, and execution attempts

Queue delivery is at-least-once, so the Evaluation Worker fences execution in Neon rather than trusting the message.

Persistence is split so a retry never overwrites earlier output. `evaluation_run_attempts` holds one row per attempt with a unique `(evaluation_run_id, attempt)` identity, lifecycle timestamps, `status`, and `failure_category`. `evaluation_run_results` holds the outcome, result payload, and evidence references keyed by `evaluation_run_attempt_id`, so results are attempt-scoped. `evaluation_runs.fencing_token` is a generation counter; `evaluation_outbox` gained retry-intent columns (`attempt`, `dispatch_claim_token`, `dispatch_lease_expires_at`).

Claiming is a single transaction that validates message identity (tenant, run, evaluation), serializes claimers per run, creates the attempt row, and grants a lease plus fencing token. It returns exactly one outcome: `claimed`, `already_active`, `already_terminal`, or `stale`. Only `claimed` reaches execution; the other three acknowledge the delivery without running it, which is what makes Queue redelivery safe.

Every subsequent worker mutation — lease renewal, attempt completion, failure — is conditional on the current fencing token, a matching tenant/run/attempt, an active state, and an unexpired lease measured against the database clock. An expired executor therefore cannot overwrite newer state.

Retry attempt numbers come from persisted state, never from counting Queue redeliveries. A scheduled handler (`scheduled()` in the Evaluation Worker, no public HTTP endpoint) scans expired leases and, in one Neon transaction, expires attempt N, advances the run fencing generation, creates attempt N+1 as `queued`, and inserts a retry dispatch outbox intent. After commit, pending intents are published through the authenticated Dispatch Worker, which may publish duplicates that claims then absorb idempotently.

Run orchestration is implemented in the Evaluation Worker (`apps/worker/src/run/orchestrator.ts`): a claimed run resolves its task/harness/grader, is driven through `provisioning → running → grading`, provisions and injects run-scoped credentials, executes the agent harness inside the Cloudflare Sandbox, collects artifacts to R2, builds observed evidence, runs the grader, and persists one terminal `EvaluationRunAttemptResult` (outcome, failure category, first-class evidence). Credential clear/revoke and sandbox destroy run on every terminal path; cleanup failures are recorded without replacing the run outcome. Agent harnesses, graders, task definitions, and the production credential provider are not registered yet, so `createCloudflareWorkerAdapters` passes empty registries and a fail-closed credential provider, and claimed runs fail closed with `task_definition_unavailable` until those land.

Two known gaps remain. `DispatchWorkerClient` (`apps/worker/src/adapters/cloudflare/dispatch_worker_client.ts`) calls the Dispatch Worker service binding with no timeout, so a hung call blocks the scheduled invocation until the platform kills it; a bounded timeout should be added. Under `wrangler dev` that call does not return at all — the Dispatch Worker logs `handling POST https://dispatch.internal/internal/dispatch` and then goes silent, so `markRetryDispatchPublished` is never reached and the intent stays leased until it expires and is re-claimed. Calling the same endpoint directly on the local port works and the published message is consumed normally, so the handler is fine and the failure is specific to the local service-binding hop. Recovered attempts therefore never receive a message locally, and the full retry loop can only be verified against a deployed worker.

### Neon connection management

The AdonisJS Container connects to Neon using Lucid's PostgreSQL driver over TLS. Use Neon’s pooled connection endpoint for runtime traffic and a direct endpoint for schema migrations or administrative operations requiring session-level PostgreSQL behavior. The Cloudflare Evaluation Worker connects through a Hyperdrive binding to Neon using a PostgreSQL driver. Keep Neon connection credentials and the dispatch service token in backend secrets; never pass them to coding-agent sandboxes.

For local project setup, link by project ID and branch, and pass `--no-env-pull` to `neon link` and `neon deploy`; the default environment pull writes database connection credentials to `.env`. The Worker’s Hyperdrive binding points to the Cloudflare config ID, not the Neon connection string.

## Worker contract ownership and bindings

The worker owns the `EvaluationRunRepository` port in `apps/worker/src/run/repository.ts`; its Neon implementation is an adapter under `apps/worker/src/adapters/neon/` and receives its connection string from the Hyperdrive binding. The port returns a typed `EvaluationConfigurationSnapshot` after tenant-scoped lookup and identifier validation.

`packages/execution` owns the platform-neutral `ExecutionEnvironment`, command, environment-handle, and artifact contracts. `packages/agents` owns `AgentHarness` and run inputs/results, depending on the execution package. `packages/graders` owns `Grader`, `GraderInput`, and structured `GraderResult`/evidence contracts. `packages/shared` owns `EvaluationConfigurationSnapshot`, JSON-safe values, and artifact references.

Artifact references include a `storage` implementation identifier (such as `r2`) so consumers can distinguish the backing store, plus a generic `key`, content type, and size; provider-specific addressing and storage operations remain inside the adapter.

### Target configuration and observed evidence boundary

`EvaluationTargetConfiguration` contains values resolved before execution and frozen after queueing:

- API and documentation pins
- SDK package and version pin
- Task definition pin
- Built-in grader pin
- Runtime and execution policy

`EvaluationObservedEvidence` contains values collected after or during execution:

- Repository snapshot
- Detected runtime
- Resolved dependencies
- Executed commands
- SDK usage
- API interactions
- Artifact references

Observed values must not be used as target configuration without an explicit conversion. This prevents the agent's actual environment or behavior from changing the evaluation target retroactively.

Consumers:

- The environment manifest consumes target configuration to prepare the agent environment.
- Graders consume target configuration and observed evidence to evaluate outcomes.
- The persisted evaluation snapshot stores resolved target configuration only; observed evidence is collected separately.
- Credential material is excluded from both contracts and is supplied through a separate secure provisioning boundary.

The persisted `EvaluationConfigurationSnapshot` stores the frozen run input: identity/routing fields (`apiId`, `agentIds`, `areaIds`, authentication method, sandbox URL, webhook trigger, scenario); `shared` (API, documentation, SDK, and execution-policy pins common to every task); `tasks` (per-task `{ key, definition pin, grader pin }`); and `credentialProvisioning` (non-secret provisioning metadata — source, credential reference, scope, lifetime, revocation, audit, injection — for every planned run). Task keys and per-task pins are resolved by the control plane at creation time, and credential provisioning metadata is generated per planned run inside the same transaction. The validator rejects raw credential material, and the snapshot is immutable once the evaluation is queued. The worker resolves the task definition body from a worker-side catalog by task key at claim time and verifies the registered definition pin (immutableRef + digest) against the frozen snapshot pin (`apps/worker/src/run/specification.ts`); a missing or mismatched pinned input fails the attempt closed with a categorized `EvaluationSpecificationError` before any Sandbox is created.

Persistence, canonical record resolution, evidence collection, and credential provisioning are implemented by their respective downstream tasks.

Cloudflare-specific bindings are composed in worker adapters: `HYPERDRIVE` for PostgreSQL, `RUN_SANDBOXES` for the Sandbox Durable Object/container, and `EVIDENCE_BUCKET` for R2. The Sandbox Durable Object starts a container from the worker Dockerfile with the run's network policy (unrestricted internet by default, per the product decision in "Sandbox resource limits and egress enforcement"; an omitted policy at the adapter boundary stays restricted); the R2 adapter stores artifacts under tenant/evaluation/run/attempt-scoped keys. `apps/worker/wrangler.jsonc` declares the Hyperdrive config ID and R2 bucket name for the current Cloudflare account; update both values when targeting another account.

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

> **Superseded 2026-12-17** — no grader runs; the orchestrator finalizes evidence and records an execution outcome. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

```ts
export interface Grader {
  run(input: GraderInput): Promise<GraderResult>;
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

> **Superseded 2026-12-17** — no failure classification without expected outcomes. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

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

> **Superseded 2026-12-17** — no score is produced. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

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

> **Superseded 2026-12-17** — recommendations depended on classified failures. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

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

- AdonisJS control plane on Railway
- Dedicated Dispatch Worker for authenticated queue ingress (producer)
- Separate Cloudflare Evaluation Worker for queue consumption and orchestration
- Cloudflare Sandbox provider
- Neon PostgreSQL persistence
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
- Outbound network access is unrestricted by default (product decision: agents reproduce real developer conditions); a target may opt into a host allowlist
- Validate file paths
- Restrict command execution
- Authenticate internal APIs
- Apply retention policies
- Audit sensitive operations

## Development phases

### Phase 1 — Local vertical slice

AdonisJS, PostgreSQL, Node.js worker, LocalDockerProvider, one sample API, one task, one harness, static/API graders, and evidence persistence.

Goal: run one complete evaluation locally.

### Phase 2 — Cloudflare deployment and execution

Deploy the AdonisJS control plane on Railway from `apps/api/Dockerfile`, with pooled and direct Neon endpoints; deploy the Dispatch Worker as an authenticated queue-ingress producer and the Evaluation Worker as a Cloudflare Worker Queue consumer with Neon access through Hyperdrive; dispatch run messages to Cloudflare Queues through the Dispatch Worker; and add Cloudflare Sandbox execution, credential injection, artifact collection, cleanup, and network policy.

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
- Will evaluation runs fit within the 15-minute Cloudflare Queue consumer invocation limit, or should the Worker start a Cloudflare Workflow for durable long-running orchestration?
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

> A TypeScript-based control plane that orchestrates reproducible coding-agent evaluations in isolated execution environments, records what the agent did, stores evidence, and presents it to the API provider.

> **Superseded 2026-12-17** — the previous wording ("runs deterministic outcome-based graders") no longer applies. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).
