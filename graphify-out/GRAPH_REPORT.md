# Graph Report - api-agent-inspector  (2026-10-12)

## Corpus Check
- 255 files · ~130,189 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 2103 nodes · 2820 edges · 218 communities (142 shown, 76 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 54 edges (avg confidence: 0.73)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b98c8a57`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- static_evaluation_fixture.integration.test.ts
- API Agent Readiness — Technical Design
- devDependencies
- SessionController
- schema.ts
- overview.tsx
- @adonisjs/eslint-config
- agents/package.json
- execution/package.json
- graders/package.json
- shared/package.json
- dependencies
- new.tsx
- scripts
- compilerOptions
- imports
- app.tsx
- dispatch_contracts.ts
- encryption.ts
- dev.mjs
- passThroughEnv
- kernel.ts
- inertia_middleware.ts
- TenantContext
- include
- validators/user.ts
- AuthMiddleware
- api/tsconfig.json
- worker/tsconfig.json
- agents/tsconfig.json
- execution/tsconfig.json
- graders/tsconfig.json
- shared/tsconfig.json
- auth.ts
- inertia.ts
- dashboard.tsx
- api_provider.ts
- ref_eslint_js
- vite.ts
- configuration_snapshot.ts
- graphify.js
- Dub Design Tokens (colors, typography, spacing, radius, shadows, surfaces)
- HttpExceptionHandler
- hash.ts
- logger.ts
- opencode-logo-dark.svg
- opencode-logo-light.svg
- types.ts
- apps_api_adonisjs_server_controllers
- ContainerBindingsMiddleware
- SilentAuthMiddleware
- cors.ts
- shield.ts
- static.ts
- OpenAI Codex (Agent Harness Brand)
- Writing Icon (SVG)
- opencode.json
- api/eslint.config.js
- NewAccountController
- Api
- EvaluationSandboxDurableObject
- agents/src/index.ts
- execution/src/index.ts
- graders/src/index.test.ts
- Evaluation
- EvaluationRun
- Tenant
- ApisController
- GuestMiddleware
- TenantMiddleware
- User
- UserTransformer
- app.ts
- validator.ts
- evaluations.spec.ts
- tenancy.spec.ts
- verify.mjs
- dispatch-worker/package.json
- evaluation_outbox.ts
- evaluation_run_status_history.ts
- evaluation_status_history.ts
- validators/api.ts
- bodyparser.ts
- database.ts
- session.ts
- csrf
- newResourceHandler
- devDependencies
- eslint-plugin-react-hooks
- prelude.mjs
- packages_shared_dist_src_index
- @japa/assert
- @japa/plugin-adonisjs
- @japa/runner
- pino-pretty
- @poppinss/ts-exec
- prettier
- axios_outbound_http_client.ts
- @types/node
- evaluation_status.ts
- @types/react-dom
- typescript
- vite
- @vitejs/plugin-react
- youch
- apis.spec.ts
- apps_api_adonisjs_server_controllers_controllers
- Features
- Self-Verification: Feature Map + Verification CLI
- list_recent_evaluations_service.ts
- dispatch-worker/tsconfig.json
- effect-ts/SKILL.md
- FakeDispatchWorker
- evaluation_response_service.ts
- OutboundHttpClientProvider
- CreateAccountService
- DispatchEvaluationService
- Production Impact: will this change hurt production?
- evaluation_credential_provisioning.ts
- evaluation_run_orchestrator.test.ts
- evaluation_run_orchestrator.ts
- FakeExecutionEnvironment
- FakeCredentialedApiEnvironment
- @japa/browser-client
- hot-hook
- Neon
- Managed Better Auth: implement login
- Lakebase Postgres Branching
- Neon Functions
- Postgres Egress Optimizer
- Neon AI Gateway
- Neon Object Storage
- Function Triggers
- Lakebase Postgres
- Sentry (errors, logs, and traces)
- local-postgres/package.json
- Production hardening for Neon Functions
- Semantic Vector Search
- Mastra agents with Mastra Studio observability
- Server-sent events (SSE) on Neon Functions
- hybrid-search.md
- AI SDK agents on Neon Functions
- Managing Lakebase Search with Drizzle
- Claimable Neon
- MCP servers on Neon Functions
- Full-Text Search with BM25 Ranking
- Setup Flow
- Troubleshooting and Neon-Specific Performance
- @japa/api-client
- Logs: CLI, Loki, and SDK pagination
- neon/references/function-triggers.md
- parse-env.md
- sdk.md
- postgres_evaluation_run_repository.ts
- main.ts
- PostgresEvaluationRunRepository
- evaluation_task_definition.ts
- evaluation_run_consumer.test.ts
- dispatch_worker_client.ts
- redaction.ts
- evaluation_observed_evidence.ts
- eslint-plugin-boundaries
- EvaluationRunOrchestrator
- WebSocket Servers
- better-sqlite3
- validators/evaluation.ts
- transition_evaluation_run_status_service.ts
- credentialed_evaluation_fixture.integration.test.ts
- fixture.local/resource-api
- credential_provider.ts
- create_evaluation_service.ts
- @adonisjs/prettier-config
- eslint
- @types/luxon
- ref_vitest
- credential_provider.test.ts
- immutable_pins.ts
- fake_credential_provider.ts
- evaluation_payload.ts
- eslint-plugin-react

## God Nodes (most connected - your core abstractions)
1. `imports` - 20 edges
2. `EvaluationSandboxDurableObject` - 20 edges
3. `passThroughEnv` - 20 edges
4. `Neon Functions` - 20 edges
5. `EvaluationRunRepository` - 19 edges
6. `compilerOptions` - 19 edges
7. `passThroughEnv` - 19 edges
8. `API Agent Readiness — Technical Design` - 17 edges
9. `fromRoot()` - 16 edges
10. `PostgresEvaluationRunRepository` - 15 edges

## Surprising Connections (you probably didn't know these)
- `Two-Runner Testing Strategy (Japa vs Vitest)` --conceptually_related_to--> `Node.js Evaluation Worker (orchestrator)`  [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md
- `Core Model (API → Environment → Tasks → Graders)` --semantically_similar_to--> `Four Core Primitives (API → Environment → Tasks → Graders)`  [INFERRED] [semantically similar]
  docs/api-agent-readiness-technical-design-updated.md → docs/api-agent-readiness-product-brief.md
- `Three-Plane Architecture (Control / Orchestrator / Execution)` --rationale_for--> `AdonisJS Control Plane`  [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md
- `Three-Plane Architecture (Control / Orchestrator / Execution)` --conceptually_related_to--> `Node.js Evaluation Worker (orchestrator)`  [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md
- `Three-Plane Architecture (Control / Orchestrator / Execution)` --rationale_for--> `Cloudflare Execution Plane`  [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Design system enforcement chain (AGENTS.md → SKILL.md → DESIGN.md → tokens)** — agents_md, _opencode_skill_design_system_skill_md, _opencode_skill_design_system_design_md, _opencode_skill_design_system_design_design_tokens [EXTRACTED 1.00]
- **API → Environment → Tasks → Graders pipeline** — docs_api_agent_readiness_product_brief_md_four_core_primitives, docs_api_agent_readiness_product_brief_md_api_primitive, docs_api_agent_readiness_product_brief_md_environment_primitive, docs_api_agent_readiness_product_brief_md_task_primitive, docs_api_agent_readiness_product_brief_md_grader_primitive [EXTRACTED 1.00]
- **Durable evaluation run protocol (Evaluation → Run → Attempt → GraderResult)** — docs_evaluation_api_architecture_review_html_evaluation, docs_evaluation_api_architecture_review_html_evaluation_run, docs_evaluation_api_architecture_review_html_execution_attempt, docs_evaluation_api_architecture_review_html_grader_result, docs_evaluation_api_architecture_review_html_outbox_pattern, docs_evaluation_api_architecture_review_html_configuration_snapshot [INFERRED 0.85]

## Communities (218 total, 76 thin omitted)

### Community 0 - "static_evaluation_fixture.integration.test.ts"
Cohesion: 0.12
Nodes (10): environmentHandle, environmentManifest, fixtureRepositoryPath, loadRepositoryFixture(), runStaticEvaluation(), StaticFixtureAgentHarness, StaticFixtureExecutionEnvironment, StaticResourceCreationGrader (+2 more)

### Community 1 - "API Agent Readiness — Technical Design"
Cohesion: 0.08
Nodes (42): DESIGN.md — Dub Style Reference, design-system SKILL.md, Graphify Knowledge Graph, Public ID Convention (public_id + nanoid), Two-Runner Testing Strategy (Japa vs Vitest), Three-Plane Architecture (Control / Orchestrator / Execution), UI Validation Visual Feedback Loop (portless + Playwright), API Agent Readiness — Product Brief (+34 more)

### Community 2 - "devDependencies"
Cohesion: 0.04
Nodes (48): @api-agent-inspector/graders, dependencies, @api-agent-inspector/agents, @api-agent-inspector/execution, @api-agent-inspector/graders, @api-agent-inspector/shared, @cloudflare/sandbox, effect (+40 more)

### Community 4 - "schema.ts"
Cohesion: 0.38
Nodes (12): ApiSchema, EvaluationOutboxSchema, EvaluationRunAttemptSchema, EvaluationRunResultSchema, EvaluationRunSchema, EvaluationRunStatusHistorySchema, EvaluationSchema, EvaluationStatusHistorySchema (+4 more)

### Community 5 - "overview.tsx"
Cohesion: 0.07
Nodes (18): ApiRow, apis, ApiSummary, chart, chartMeta, EvaluationRow, Issue, issues (+10 more)

### Community 7 - "agents/package.json"
Cohesion: 0.06
Nodes (32): dependencies, @api-agent-inspector/execution, @api-agent-inspector/shared, devDependencies, eslint, @eslint/js, @types/node, typescript (+24 more)

### Community 8 - "execution/package.json"
Cohesion: 0.06
Nodes (30): dependencies, @api-agent-inspector/shared, devDependencies, eslint, @eslint/js, @types/node, typescript, typescript-eslint (+22 more)

### Community 9 - "graders/package.json"
Cohesion: 0.06
Nodes (34): dependencies, @api-agent-inspector/agents, @api-agent-inspector/execution, @api-agent-inspector/shared, devDependencies, eslint, @eslint/js, @types/node (+26 more)

### Community 10 - "shared/package.json"
Cohesion: 0.07
Nodes (27): devDependencies, eslint, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines (+19 more)

### Community 11 - "dependencies"
Cohesion: 0.04
Nodes (47): @adonisjs/auth, @adonisjs/core, @adonisjs/cors, @adonisjs/inertia, @adonisjs/lucid, @adonisjs/session, @adonisjs/shield, @adonisjs/static (+39 more)

### Community 13 - "new.tsx"
Cohesion: 0.11
Nodes (20): apps_api_inertia_assets_claude_log, apps_api_inertia_assets_codex_logo, apps_api_inertia_assets_opencode_logo_light, apps_api_inertia_assets_writing, IconName, AgentOption, agents, ApiSummary (+12 more)

### Community 14 - "scripts"
Cohesion: 0.07
Nodes (26): @neon/config, @neon/env, dependencies, @neon/config, @neon/env, devDependencies, effect, portless (+18 more)

### Community 15 - "compilerOptions"
Cohesion: 0.10
Nodes (20): ES2023, compilerOptions, composite, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, incremental (+12 more)

### Community 16 - "imports"
Cohesion: 0.05
Nodes (41): engines, node, hotHook, boundaries, imports, #abilities/*, #clients/*, #config/* (+33 more)

### Community 17 - "app.tsx"
Cohesion: 0.24
Nodes (7): apps_api_adonisjs_client_registry_index, apps_api_adonisjs_client_registry_index_registry, client, urlFor, apps_api_inertia_css_app, Layout(), ref_generated_data

### Community 18 - "dispatch_contracts.ts"
Cohesion: 0.50
Nodes (4): DispatchEvaluationRequest, dispatchRequestPath, DispatchRunRequest, EvaluationRunQueueMessage

### Community 19 - "encryption.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, encryptionConfig, EncryptorsList

### Community 20 - "dev.mjs"
Cohesion: 0.06
Nodes (27): APP_ROOT, APP_ROOT, APP_ROOT, plugins, runnerHooks, apiEnv, apiPort, assertApiPortAvailable() (+19 more)

### Community 21 - "passThroughEnv"
Cohesion: 0.06
Nodes (46): .adonisjs/**, APP_KEY, APP_URL, ^build, CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE, DB_CONNECTION, DB_DATABASE, DB_HOST (+38 more)

### Community 23 - "inertia_middleware.ts"
Cohesion: 0.29
Nodes (4): @adonisjs/inertia/types, InertiaMiddleware, MiddlewareSharedProps, SharedProps

### Community 25 - "include"
Cohesion: 0.14
Nodes (13): compilerOptions, jsx, module, paths, extends, include, @generated/*, ../.adonisjs/client/* (+5 more)

### Community 28 - "api/tsconfig.json"
Cohesion: 0.25
Nodes (7): compilerOptions, jsx, outDir, rootDir, extends, references, @adonisjs/tsconfig/tsconfig.app.json

### Community 29 - "worker/tsconfig.json"
Cohesion: 0.15
Nodes (12): compilerOptions, outDir, tsBuildInfoFile, types, exclude, extends, include, @cloudflare/workers-types (+4 more)

### Community 30 - "agents/tsconfig.json"
Cohesion: 0.18
Nodes (10): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, dist, node_modules (+2 more)

### Community 31 - "execution/tsconfig.json"
Cohesion: 0.18
Nodes (10): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, dist, node_modules (+2 more)

### Community 32 - "graders/tsconfig.json"
Cohesion: 0.18
Nodes (10): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, dist, node_modules (+2 more)

### Community 33 - "shared/tsconfig.json"
Cohesion: 0.18
Nodes (10): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, dist, node_modules (+2 more)

### Community 34 - "auth.ts"
Cohesion: 0.29
Nodes (5): @adonisjs/auth/types, @adonisjs/core/types, authConfig, Authenticators, EventsList

### Community 36 - "dashboard.tsx"
Cohesion: 0.33
Nodes (6): apps_api_inertia_css_dashboard, activeNavItem(), DashboardLayout(), Icon(), iconPaths, navItems

### Community 37 - "api_provider.ts"
Cohesion: 0.29
Nodes (5): @adonisjs/core/http, ApiSerializer, HttpContext, serialize, serializer

### Community 41 - "configuration_snapshot.ts"
Cohesion: 0.21
Nodes (20): CreateEvaluationRequest, CreateEvaluationResponse, EvaluationRunSummary, EvaluationAgentId, evaluationAgentIds, EvaluationAreaId, evaluationAreaIds, EvaluationAuthMethod (+12 more)

### Community 42 - "graphify.js"
Cohesion: 0.40
Nodes (3): IMPORTANT: keep the reminder string free of backticks and $(...) constructs., ref_fs, ref_path

### Community 43 - "Dub Design Tokens (colors, typography, spacing, radius, shadows, surfaces)"
Cohesion: 0.50
Nodes (4): Border-First Elevation Philosophy, Dub Design Tokens (colors, typography, spacing, radius, shadows, surfaces), Pill Architecture (9999px radius system), Tokens-Only Styling Rule

### Community 45 - "hash.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, hashConfig, HashersList

### Community 46 - "logger.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, loggerConfig, LoggersList

### Community 47 - "opencode-logo-dark.svg"
Cohesion: 0.83
Nodes (3): Dark Theme Logo Variant, OpenCode Brand Logo, Square Glyph Mark (dark #4B4646 square on light #F1ECEC background)

### Community 48 - "opencode-logo-light.svg"
Cohesion: 0.67
Nodes (3): Inertia Dashboard Branding, Light Theme Logo Variant, OpenCode Brand Logo

### Community 49 - "types.ts"
Cohesion: 0.50
Nodes (3): InertiaConfig, @inertiajs/core, InertiaProps

### Community 58 - "OpenAI Codex (Agent Harness Brand)"
Cohesion: 1.00
Nodes (3): OpenAI Codex (Agent Harness Brand), Codex Logo (SVG), Dashboard Agent Harness UI Usage

### Community 59 - "Writing Icon (SVG)"
Cohesion: 0.67
Nodes (3): Writing Icon (SVG), Inertia React UI Assets, Pencil-on-Document Writing Icon Concept

### Community 60 - "opencode.json"
Cohesion: 0.25
Nodes (7): type, url, mcp, Doc Cloudflare, plugin, $schema, .opencode/plugins/graphify.js

### Community 61 - "api/eslint.config.js"
Cohesion: 0.60
Nodes (3): boundaryElements, boundaryPlugin, httpClientPackages

### Community 67 - "EvaluationSandboxDurableObject"
Cohesion: 0.09
Nodes (8): CloudflareEvaluationWorkerEnvironment, CloudflareExecutionEnvironment, EvaluationSandboxDurableObject, normalizeWorkspacePath(), createObject(), createStorage(), execCalls, notConfiguredCredentialProvider

### Community 68 - "agents/src/index.ts"
Cohesion: 0.12
Nodes (16): AgentHarness, AgentRunCredentialScope, AgentRunInput, AgentRunMappingError, AgentRunMappingErrorCategory, AgentRunMappingInput, AgentRunResult, AgentRunStatus (+8 more)

### Community 69 - "execution/src/index.ts"
Cohesion: 0.07
Nodes (31): Artifact, cleanupTriggers, CreateEnvironmentInput, EnvironmentCleanup, EnvironmentCleanupTrigger, EnvironmentHandle, EnvironmentManifest, EnvironmentManifestValidationIssue (+23 more)

### Community 70 - "graders/src/index.test.ts"
Cohesion: 0.11
Nodes (17): classifyAgentRunFailure(), FailureCategory, Grader, GraderEvidence, GraderInput, GraderInputMappingError, GraderInputMappingRequest, GraderResult (+9 more)

### Community 89 - "verify.mjs"
Cohesion: 0.07
Nodes (70): checkMap(), findMatches(), main(), normalizePath(), parseCodeRoutes(), renderMarkdown(), renderToDisk(), resolveFeatureRef() (+62 more)

### Community 90 - "dispatch-worker/package.json"
Cohesion: 0.06
Nodes (33): dependencies, @api-agent-inspector/shared, effect, devDependencies, @cloudflare/workers-types, eslint, @eslint/js, typescript (+25 more)

### Community 97 - "database.ts"
Cohesion: 0.67
Nodes (3): dbConfig, pgConnection(), requirePg()

### Community 102 - "newResourceHandler"
Cohesion: 0.25
Nodes (6): newResourceHandler(), TestNewResourceHandlerCreatesResource(), resource, net/http.Request, net/http.ResponseWriter, testing.T

### Community 103 - "devDependencies"
Cohesion: 0.29
Nodes (7): @adonisjs/assembler, @adonisjs/tsconfig, devDependencies, @adonisjs/assembler, @adonisjs/tsconfig, @types/react, @types/react

### Community 105 - "prelude.mjs"
Cohesion: 0.08
Nodes (56): BOOLEAN_FLAGS, commandCheck(), commandResources(), commandVerdict(), hasCitation(), isCitation(), main(), printFinding() (+48 more)

### Community 106 - "packages_shared_dist_src_index"
Cohesion: 0.17
Nodes (16): makeCloudflareQueueLayer(), QueueBinding, Dispatcher, Env, handleRequest, isAuthorized(), json(), makeRuntime() (+8 more)

### Community 113 - "axios_outbound_http_client.ts"
Cohesion: 0.46
Nodes (5): AxiosOutboundHttpClient, OutboundHttpClient, OutboundHttpMethod, OutboundHttpRequest, OutboundHttpResponse

### Community 115 - "evaluation_status.ts"
Cohesion: 0.10
Nodes (26): ArtifactReference, JsonValue, EvaluationObservedEvidence, EvaluationRunAttemptOutcome, evaluationRunAttemptOutcomes, EvaluationRunAttemptResult, EvaluationRunAttemptResultValidationIssue, EvaluationRunAttemptStatus (+18 more)

### Community 134 - "Features"
Cohesion: 0.17
Nodes (11): Dashboard shell and sidebar navigation (`shell.sidebar`), Evaluation setup form (`evaluations.new`), Feature Map, Features, Login (`auth.login`), Overview — First evaluation (API, no evaluations) (`overview.first-evaluation`), Overview — Full dashboard (evaluations exist) (`overview.dashboard`), Overview — Get started (no API yet) (`overview.get-started`) (+3 more)

### Community 135 - "Self-Verification: Feature Map + Verification CLI"
Cohesion: 0.13
Nodes (14): Authentication, Evidence bundle, Extending the map, Feature Map format (`feature-map.json`), Flow step verbs, Gotchas (learned the hard way), Layer boundary checks (controller vs service), Maintaining the map (+6 more)

### Community 136 - "list_recent_evaluations_service.ts"
Cohesion: 0.22
Nodes (6): EvaluationStatusDisplay, evaluationStatusLabels, formatDuration(), ListRecentEvaluationsService, TransitionEvaluationStatusService, packages_shared_dist_src_index_evaluationstatus

### Community 137 - "dispatch-worker/tsconfig.json"
Cohesion: 0.14
Nodes (13): compilerOptions, outDir, tsBuildInfoFile, types, exclude, extends, include, @cloudflare/workers-types (+5 more)

### Community 139 - "FakeDispatchWorker"
Cohesion: 0.29
Nodes (3): FakeDispatchWorker, fakeDispatchWorkerPort, RecordedDispatchRequest

### Community 145 - "Production Impact: will this change hurt production?"
Cohesion: 0.18
Nodes (10): 1. Prelude (deterministic, ~200ms, no model), 2. Resolve the affected resources, 3. Build the trajectory ledger, 4. Report, Budget, Known limits — state these, do not paper over them, Production Impact: will this change hurt production?, Rules the prelude enforces (+2 more)

### Community 146 - "evaluation_credential_provisioning.ts"
Cohesion: 0.19
Nodes (17): isRecord(), CredentialInjectionTarget, CredentialProvisioningSource, credentialProvisioningSources, CredentialProvisioningValidationIssue, findForbiddenCredentialKeys(), isEvaluationCredentialProvisioning(), normalizeEvaluationCredentialProvisioning() (+9 more)

### Community 148 - "evaluation_run_orchestrator.test.ts"
Cohesion: 0.11
Nodes (11): build(), claimFor(), completedAgentResult, FakeGrader, FakeHarness, FakeRepository, graderResult(), snapshot (+3 more)

### Community 149 - "evaluation_run_orchestrator.ts"
Cohesion: 0.16
Nodes (13): artifactPathSegments(), R2ArtifactStore, ArtifactScope, ArtifactStore, buildEnvironmentManifest(), buildErrorResult(), destroyOn, EvaluationRunOrchestratorDeps (+5 more)

### Community 150 - "FakeExecutionEnvironment"
Cohesion: 0.15
Nodes (3): FakeCredentialProvider, FakeExecutionEnvironment, targetKey()

### Community 155 - "Neon"
Cohesion: 0.05
Nodes (35): Auth, 1. Install the Neon CLI, 2. Install the Neon MCP Server, 3. Install Neon Agent Skills, 4. Link Your Project and Get Started, Architecture: How to Use Neon, Backend Primitives, Bootstrap a New Project (+27 more)

### Community 156 - "Managed Better Auth: implement login"
Cohesion: 0.08
Nodes (23): Auth emails, Cross-subdomain vs bearer JWT, Data API identity, Environment, Managed Better Auth: implement login, Next.js, Organization invitations, Packages (+15 more)

### Community 157 - "Lakebase Postgres Branching"
Cohesion: 0.08
Nodes (25): Beta Support Guidance (Mandatory), Branch Type Decision, Branching in CI/CD, CLI usage, Console and API usage, Create a Normal Branch (Preferred for Real-Data Migration Testing), Create a Schema-Only Branch (Beta, Sensitive Data), Example 1: Migration testing with realistic data (+17 more)

### Community 158 - "Neon Functions"
Cohesion: 0.10
Nodes (21): Application instrumentation, Architecture: Where Functions Fit, Availability, Built-in branch logs, Connecting to Postgres, Develop Locally and Deploy, Environment Variables, Function Triggers (+13 more)

### Community 159 - "Postgres Egress Optimizer"
Cohesion: 0.12
Nodes (16): Application-side aggregation, Check if pg_stat_statements is available, Diagnostic queries, Further Reading, Handle empty stats, High-frequency queries on static data, Interpret the results, JOIN duplication (+8 more)

### Community 160 - "Neon AI Gateway"
Cohesion: 0.12
Nodes (15): Availability, Build Agents with Mastra (Recommended), Build Agents with the Vercel AI SDK (Recommended), Enabling the gateway: plan and model-catalog gating, Environment Variables, Further Reading, List Available Models at Runtime (`/v1/models`), Model Identifiers (+7 more)

### Community 161 - "Neon Object Storage"
Cohesion: 0.12
Nodes (15): Architecture: Where Object Storage Fits, Availability, Built-in Branch Logs, CLI Bucket and Object Commands, Environment Variables, Further Reading, Neon Documentation, Neon Infrastructure as Code (`neon.ts`) (+7 more)

### Community 162 - "Function Triggers"
Cohesion: 0.15
Nodes (13): CLI, Delivery payload, Fields, Function Triggers, Inheritance, Local `neon dev`, Logs, MCP backup (+5 more)

### Community 163 - "Lakebase Postgres"
Cohesion: 0.15
Nodes (13): Autoscaling, Branching, Connection Pooling, Gotchas, Instant Restore, IP Allow Lists, Lakebase Postgres, Lakebase Search (+5 more)

### Community 164 - "Sentry (errors, logs, and traces)"
Cohesion: 0.20
Nodes (10): 1. Initialize before anything else, 2. Provide the DSN as a deploy-time secret, 3. Create the request span and catch route errors, 4. Errors are for failures; logs are for the story, 5. Trace the agent itself, Environment variables, Other Node integrations, Sentry error monitoring on Neon Functions (+2 more)

### Community 165 - "local-postgres/package.json"
Cohesion: 0.40
Nodes (4): name, private, scripts, dev

### Community 166 - "Production hardening for Neon Functions"
Cohesion: 0.22
Nodes (9): Choose the caller shape, Function Triggers only, Limit authenticated application work, Native URL, Preserve existing clients, Production hardening for Neon Functions, Public consumers through a Worker, Reject these (+1 more)

### Community 167 - "Semantic Vector Search"
Cohesion: 0.22
Nodes (9): Build the Index, Contents, Create the Extension, Prepare Embeddings, Query, Semantic Vector Search, Tune Search, Tune the Index (+1 more)

### Community 168 - "Mastra agents with Mastra Studio observability"
Cohesion: 0.25
Nodes (8): 1. Define the agent against the Neon AI Gateway, 2. Wire observability to Mastra Studio, 3. Structured output through the gateway, 4. Create the Mastra project + token with the CLI, 5. Pass the creds via `neon.ts` (third-party env), 6. Verify, Further reading, Mastra agents with Mastra Studio observability

### Community 169 - "Server-sent events (SSE) on Neon Functions"
Cohesion: 0.25
Nodes (7): Caveats, Client, Minimal SSE endpoint (no framework), Push to every client, across isolates, Server-sent events (SSE) on Neon Functions, Wire format (just text), With Hono

### Community 170 - "hybrid-search.md"
Cohesion: 0.43
Nodes (3): Adapt the Hybrid Search, Hybrid Search, RRF Example

### Community 172 - "AI SDK agents on Neon Functions"
Cohesion: 0.29
Nodes (7): 1. Declare the gateway and the function, 2. The handler: stream a tool-calling agent, 3. Generate images and persist them, 4. Call it directly from the client (don't proxy the stream), 5. Run and deploy, AI SDK agents on Neon Functions, Further reading

### Community 173 - "Managing Lakebase Search with Drizzle"
Cohesion: 0.29
Nodes (7): BM25 Index, Config, Extensions, Managing Lakebase Search with Drizzle, Query, Schema, Tune Per Query

### Community 174 - "Claimable Neon"
Cohesion: 0.29
Nodes (6): Claim, Claimable Neon, If neon claim is missing, Path, With REST, With the CLI

### Community 175 - "MCP servers on Neon Functions"
Cohesion: 0.33
Nodes (6): Authenticating the server, MCP servers on Neon Functions, Option 1 — OAuth via the Better Auth MCP plugin (best for third-party clients), Option 2 — API key or session JWT via self-hosted Better Auth (simplest), Testing, The server

### Community 176 - "Full-Text Search with BM25 Ranking"
Cohesion: 0.33
Nodes (6): Full-Text Search with BM25 Ranking, Prepare and Index Text, Query and Interpret Scores, Set Parameters at Build Time or Per Query, Set the Candidate Limit, Use Prefilter Selectively

### Community 177 - "Setup Flow"
Cohesion: 0.33
Nodes (6): 1. Select the organization and project, 2. Get the connection string, 3. Pick the connection method and driver, 4. Set up the schema, Setup Flow, When to use pooled vs direct connections

### Community 178 - "Troubleshooting and Neon-Specific Performance"
Cohesion: 0.33
Nodes (6): Choose CLI or MCP, Inspect Neon Cache Behavior Per Query, Interpret Results Safely, Performance Workflow, Pick the Diagnostic, Troubleshooting and Neon-Specific Performance

### Community 185 - "postgres_evaluation_run_repository.ts"
Cohesion: 0.18
Nodes (10): activeRunStatuses, AttemptRow, OutboxRow, RecoveryRow, RunRow, terminalRunStatuses, decodeEvaluationRunQueueMessage, evaluationRunQueueMessageSchema (+2 more)

### Community 186 - "main.ts"
Cohesion: 0.12
Nodes (18): createCloudflareWorkerAdapters(), ConsumableClaimOutcome, EvaluationRunConsumer, EvaluationRunConsumptionResult, EvaluationRunRepository, PendingRetryDispatch, PersistedEvaluationRun, dispatchRetry() (+10 more)

### Community 188 - "evaluation_task_definition.ts"
Cohesion: 0.15
Nodes (22): addPinIssues(), validObservedEvidence, validPin, validTargetConfiguration, validTaskDefinition, isImmutableVersionPin(), mutableReferenceAliases, normalizeImmutableVersionPin() (+14 more)

### Community 189 - "evaluation_run_consumer.test.ts"
Cohesion: 0.14
Nodes (10): runIntegrationTest, claim, completedResult, consume, message, run(), EvaluationRunExecution, message (+2 more)

### Community 191 - "redaction.ts"
Cohesion: 0.33
Nodes (9): authorizationValue, RedactedError, redactEnvironmentVariables(), redactError(), redactEvidenceValue(), redactSecretText(), replaceKnownSecrets(), secretAssignment (+1 more)

### Community 194 - "evaluation_observed_evidence.ts"
Cohesion: 0.20
Nodes (15): isEvaluationObservedEvidence(), normalizeEvaluationObservedEvidence(), ObservedApiInteraction, ObservedCommand, ObservedDependency, ObservedEvidenceValidationIssue, ObservedRepository, ObservedRuntime (+7 more)

### Community 198 - "EvaluationRunOrchestrator"
Cohesion: 0.26
Nodes (6): EvaluationRunConsumerDeps, buildGradedResult(), EvaluationRunOrchestrator, findRunCredentialProvisioning(), Harness, ClaimedEvaluationRun

### Community 199 - "WebSocket Servers"
Cohesion: 0.50
Nodes (4): Client must reconnect, Heartbeat (keep the socket alive), Keeping clients in sync across isolates (do not skip this), WebSocket Servers

### Community 201 - "validators/evaluation.ts"
Cohesion: 0.25
Nodes (7): createEvaluationValidator, immutableVersionPin, sharedPins, packages_shared_dist_src_index_evaluationagentids, packages_shared_dist_src_index_evaluationareaids, packages_shared_dist_src_index_evaluationauthmethods, packages_shared_dist_src_index_webhooktriggers

### Community 203 - "credentialed_evaluation_fixture.integration.test.ts"
Cohesion: 0.17
Nodes (9): credentialProvisioning, CredentialProvisioningPlanTarget, environmentHandle, environmentManifest, expectedScope, FakeAuthenticatedResourceGrader, fixtureTime, targetConfiguration (+1 more)

### Community 205 - "credential_provider.ts"
Cohesion: 0.27
Nodes (7): CredentialProvisioningFailureCategory, EvaluationCredentialProvider, ProvisionAgentRunCredentialInput, provisionAgentRunCredentials(), ProvisionedCredentialSession, sameScope(), targetKey()

### Community 206 - "create_evaluation_service.ts"
Cohesion: 0.13
Nodes (8): asArray(), EvaluationsController, CreateEvaluationService, pin(), taskKeysByArea, SubmitEvaluationService, packages_shared_dist_src_index_createevaluationrequest, packages_shared_dist_src_index_evaluationareaid

### Community 211 - "ref_vitest"
Cohesion: 0.20
Nodes (7): credentialShapes, dockerfile, workspaceImage, WranglerConfig, WranglerContainer, WranglerImage, ref_vitest

### Community 212 - "credential_provider.test.ts"
Cohesion: 0.20
Nodes (6): CredentialProvisioningError, environment, FakeSecureCredentialInjector, plan, preparedRun, scope

### Community 213 - "immutable_pins.ts"
Cohesion: 0.27
Nodes (7): isEvaluationConfigurationSnapshot(), normalizeEvaluationConfigurationSnapshot(), serializeEvaluationConfigurationSnapshot(), completeConfigurationSnapshot, completeTargetConfiguration, invalidConfigurationSnapshotFixtures, invalidTargetFixtures

### Community 214 - "fake_credential_provider.ts"
Cohesion: 0.32
Nodes (3): CredentialSecretDestination, FakeCredentialProvider, FakeCredentialProviderOptions

## Ambiguous Edges - Review These
- `Recommendations Engine` → `Configuration Snapshot (frozen versions per evaluation)`  [AMBIGUOUS]
  docs/evaluation-api-architecture-review.html · relation: conceptually_related_to
- `OpenCode Brand Logo` → `opencode-logo-dark.svg`  [AMBIGUOUS]
  apps/api/inertia/assets/opencode-logo-dark.svg · relation: rationale_for

## Knowledge Gaps
- **837 isolated node(s):** `$schema`, `.opencode/plugins/graphify.js`, `type`, `url`, `BOOLEAN_FLAGS` (+832 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **76 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Recommendations Engine` and `Configuration Snapshot (frozen versions per evaluation)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `OpenCode Brand Logo` and `opencode-logo-dark.svg`?**
  _Edge tagged AMBIGUOUS (relation: rationale_for) - confidence is low._
- **Why does `FakeExecutionEnvironment` connect `FakeExecutionEnvironment` to `evaluation_run_orchestrator.test.ts`?**
  _High betweenness centrality (0.007) - this node is a cross-community bridge._
- **What connects `$schema`, `.opencode/plugins/graphify.js`, `type` to the rest of the system?**
  _837 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `static_evaluation_fixture.integration.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12380952380952381 - nodes in this community are weakly interconnected._
- **Should `API Agent Readiness — Technical Design` be split into smaller, more focused modules?**
  _Cohesion score 0.08350951374207188 - nodes in this community are weakly interconnected._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.04081632653061224 - nodes in this community are weakly interconnected._