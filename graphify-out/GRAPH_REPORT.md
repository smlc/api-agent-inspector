# Graph Report - api-agent-inspector  (2026-12-10)

## Corpus Check
- 411 files · ~303,782 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 3577 nodes · 5132 edges · 395 communities (262 shown, 133 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 72 edges (avg confidence: 0.74)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7f5feb3c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- egress_recorder.ts
- Evaluation API Architecture Review
- devDependencies
- specification.ts
- schema.ts
- overview.tsx
- scripts
- agents/package.json
- execution/package.json
- graders/package.json
- shared/package.json
- dependencies
- new.tsx
- credential-crypto/package.json
- compilerOptions
- imports
- dashboard.tsx
- provider_model.ts
- isRecord
- dev.mjs
- passThroughEnv
- kernel.ts
- inertia_middleware.ts
- TenantContext
- include
- validators/user.ts
- api_connection_form.tsx
- api/tsconfig.json
- worker/tsconfig.json
- agents/tsconfig.json
- execution/tsconfig.json
- graders/tsconfig.json
- shared/tsconfig.json
- auth.ts
- inertia.ts
- InMemoryEvaluationRunRepository
- api_provider.ts
- worker/eslint.config.js
- vite.ts
- API Agent Readiness Platform — Technical Design
- PostgresEvaluationRunRepository
- graphify.js
- Dub Design Tokens (colors, typography, spacing, radius, shadows, surfaces)
- HttpExceptionHandler
- Dub — Style Reference
- environment_materializer.test.ts
- opencode-logo-dark.svg
- opencode-logo-light.svg
- worker_adapters.ts
- AttemptRedactor
- better-sqlite3
- SilentAuthMiddleware
- configuration_snapshot.ts
- shield.ts
- static.ts
- sandbox_egress.ts
- AGENTS.md
- OpenAI Codex (Agent Harness Brand)
- Writing Icon (SVG)
- opencode.json
- api/eslint.config.js
- api-agent-readiness-product-brief.md
- API Agent Inspector
- run/index.ts
- agents/src/index.ts
- execution/src/index.ts
- connection.tsx
- openrouter_model_catalog.ts
- Cloudflare Worker local development
- SessionController
- Development phases
- NewAccountController
- 2. Overview / Home Dashboard
- Api
- Evaluation
- Provider side
- EvaluationRun
- evaluations.spec.ts
- Tenant
- evaluation_response_service.ts
- encryption.ts
- validator.ts
- hash.ts
- logger.ts
- verify.mjs
- dispatch-worker/package.json
- OutboundHttpClientProvider
- 31. Key open questions
- api-agent-readiness-ui-spec.md
- Queue design
- validators/api.ts
- bodyparser.ts
- database.ts
- ApisController
- 23. What we should NOT build initially
- newResourceHandler
- devDependencies
- Configuration sections
- prelude.mjs
- recording_artifact_store.ts
- 5. API Detail --- Overview Tab
- Design System: API Agent Inspector UI
- AuthMiddleware
- ContainerBindingsMiddleware
- GuestMiddleware
- TenantMiddleware
- axios_outbound_http_client.ts
- User
- status/evaluation_status.ts
- CreateAccountService
- UserTransformer
- 22. MVP task design
- 9. Primitive #3 — Tasks
- 12. Important Interaction Rules
- Programmatic evaluation API
- Login
- Self-signup
- Evaluation setup form
- ref_vitest
- Overview — Full dashboard (evaluations exist)
- Overview — First evaluation (API, no evaluations)
- Overview — Get started (no API yet)
- 12. Types of graders
- 5. Core value proposition
- 20. MVP dashboard
- 27. Long-term product vision
- Features
- Self-Verification: Feature Map + Verification CLI
- index.tsx
- dispatch-worker/tsconfig.json
- effect-ts/SKILL.md
- FakeDispatchWorker
- api_connection_headers.ts
- 11. Evaluation Run Experience
- 3. APIs Screen
- 6. API Detail --- Evaluations Tab
- Production Impact: will this change hurt production?
- 7. API Detail --- Tasks Tab
- 8. API Detail --- Failures Tab
- orchestrator.test.ts
- features/README.md
- graders/src/index.test.ts
- list_evaluations_service.ts
- Dashboard shell and sidebar navigation
- app.ts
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
- 18. Recommendations engine
- Logs: CLI, Loki, and SDK pagination
- neon/references/function-triggers.md
- parse-env.md
- sdk.md
- sandbox_egress_record_store.ts
- orchestrator.ts
- evaluation_task_definition.ts
- api_connection_service.ts
- redaction.ts
- 13. Responsive Behavior
- 4. API Detail Screen
- evaluation_observed_evidence.ts
- 9. API Detail --- Recommendations Tab
- sandbox_startup_policy.ts
- hello_world_sandbox_run.ts
- dependencies
- API connection (sandbox URL and authentication headers)
- fixture.local/resource-api
- EvaluationsController
- DESIGN.md — Dub Style Reference
- Pill Architecture (9999px radius system)
- api_connection_resolver.ts
- design-system SKILL.md
- Tokens-Only Styling Rule
- Graphify Knowledge Graph
- Public ID Convention (public_id + nanoid)
- Two-Runner Testing Strategy (Japa vs Vitest)
- Three-Plane Architecture (Control / Orchestrator / Execution)
- UI Validation Visual Feedback Loop (portless + Playwright)
- tenancy.spec.ts
- ApiConnectionsController
- GraderResult (pass/fail/partial + evidence refs)
- worker/package.json
- AgentProfilesService
- evaluation_outbox.ts
- evaluation_run_status_history.ts
- evaluation_status_history.ts
- API Primitive (ground truth + API contract)
- Prefer Deterministic Graders (no LLM pass/fail)
- Environment Primitive (isolated dev environment + fairness)
- Failure Taxonomy
- Four Core Primitives (API → Environment → Tasks → Graders)
- Grader Primitive (deterministic outcome verification)
- Measure Real Outcomes Principle
- Task Primitive (progressive realistic tasks)
- AgentHarness Interface (Codex / ClaudeCode adapters)
- AdonisJS Control Plane
- Core Model (API → Environment → Tasks → Graders)
- Evaluation Lifecycle States (queued→provisioning→running→grading→completed)
- Node.js Evaluation Worker (orchestrator)
- ExecutionEnvironment Interface (LocalDocker / CloudflareSandbox providers)
- Cloudflare Execution Plane
- Two-Environment Model (coding-agent sandbox + customer API sandbox)
- API Agent Readiness — UI Specification
- API Detail Screen (tabs: overview/evaluations/tasks/failures/recommendations/config)
- Application Shell & Sidebar Navigation
- Scores Require Explanations Principle
- cors.ts
- session.ts
- scripts
- csrf
- eslint
- provider_catalog_config.ts
- eslint-plugin-react-hooks
- hot-hook
- @japa/api-client
- @japa/assert
- @japa/browser-client
- @japa/plugin-adonisjs
- @japa/runner
- pino-pretty
- @poppinss/ts-exec
- prettier
- @types/luxon
- @types/node
- ApiConnection
- typescript
- vite
- @vitejs/plugin-react
- youch
- sandbox_egress_gateway.perf.test.ts
- summary_window.ts
- Worker contract ownership and bindings
- SandboxStartupPolicyStore
- ExecutionEnvironment
- WebSocket Servers
- wrangler
- API Agent Inspector
- log_capture.ts
- create_evaluation_service.ts
- api_summary_service.ts
- Logging
- EvaluationSandboxDurableObject
- credential-crypto/tsconfig.json
- cf-api.mjs
- CloudflareExecutionEnvironment
- evaluation_sandbox_durable_object.test.ts
- api/package.json
- AgentProfilesController
- Evaluations — list and API map
- validators/agent_profile.ts
- credential-crypto/src/index.ts
- catalog/index.ts
- InMemoryExecutionEnvironment
- list_recent_evaluations_service.ts
- scripts
- agent_profiles.spec.ts
- openrouter_model_catalog_service.ts
- AgentProfile
- AgentProfileConnectionService
- Agent profiles
- AgentProfileCredential
- @adonisjs/core
- sandbox_egress_record_store.test.ts
- @adonisjs/static
- @api-agent-inspector/credential-crypto
- axios
- dispatch-worker/src/index.ts
- luxon
- pg
- react
- react-dom
- @tuyau/core
- @vinejs/vine
- agent_profile_catalog.ts
- evaluation_sandbox_durable_object.ts
- DispatchEvaluationService
- ApiConnectionVersion
- eslint-plugin-react
- ApiCatalogService
- @types/react-dom
- validators/evaluation.ts
- @inertiajs/react
- sandbox_egress_gateway.ts
- @adonisjs/eslint-config
- agent_models_catalog.spec.ts
- apis.spec.ts
- evaluations_index.spec.ts
- openrouter_model_catalog.spec.ts
- @adonisjs/inertia
- EvaluationSummaryService
- evidence_redaction.test.ts
- eslint-plugin-boundaries
- SubmitEvaluationService
- TransitionEvaluationRunStatusService
- form.tsx
- TransitionEvaluationStatusService
- evaluation_payload.ts
- validators/api_connection.ts
- execution/src/index.test.ts
- artifact_collection.ts
- sandbox_image_pins.ts
- EvaluationCredentialProvider
- executeClaim
- workspace_paths.ts
- agents/index.tsx
- logging_catalog.test.ts
- sandbox_egress_gateway.test.ts
- main.ts
- validateEnvironmentManifest
- postgres_evaluation_run_repository.ts
- evaluation_run_executor.test.ts
- sandbox_resources.ts
- worker/src/index.ts
- builtin_catalog.integration.test.ts
- credentialed_evaluation_fixture.integration.test.ts
- attempt_redactor.tear.ts
- SandboxCredentialStore
- shared/src/index.ts
- @adonisjs/assembler

## God Nodes (most connected - your core abstractions)
1. `EvaluationSandboxDurableObject` - 30 edges
2. `API Agent Readiness Platform — Technical Design` - 28 edges
3. `InMemoryExecutionEnvironment` - 24 edges
4. `isRecord()` - 23 edges
5. `InMemoryEvaluationRunRepository` - 22 edges
6. `imports` - 20 edges
7. `EvaluationCredentialProvider` - 20 edges
8. `passThroughEnv` - 20 edges
9. `Neon Functions` - 20 edges
10. `executeClaim` - 19 edges

## Surprising Connections (you probably didn't know these)
- `EvaluationNew()` --indirect_call--> `isRunnableProfile()`  [INFERRED]
  apps/api/inertia/pages/dashboard/evaluations/new.tsx → apps/api/inertia/agent_profiles.ts
- `BuiltinWorkerCatalog` --references--> `EvaluationCredentialProvider`  [EXTRACTED]
  apps/worker/src/catalog/index.ts → apps/worker/src/credential_provider.ts
- `CredentialedApiFixture` --references--> `InMemoryExecutionEnvironment`  [EXTRACTED]
  apps/worker/src/credentialed_evaluation_fixture.integration.test.ts → apps/worker/src/testing/in_memory_execution_environment.ts
- `runRecovery()` --calls--> `recoverExpiredRuns`  [EXTRACTED]
  apps/worker/src/run/recovery.test.ts → apps/worker/src/run/recovery.ts
- `normalizeEvaluationConfigurationSnapshot()` --indirect_call--> `normalizeEvaluationCredentialProvisioning()`  [INFERRED]
  packages/shared/src/evaluation/configuration_snapshot.ts → packages/shared/src/credentials/evaluation_credential_provisioning.ts

## Import Cycles
- 4-file cycle: `apps/worker/src/adapters/cloudflare/cloudflare_environment.ts -> apps/worker/src/adapters/cloudflare/evaluation_sandbox_durable_object.ts -> apps/worker/src/adapters/cloudflare/sandbox_egress.ts -> apps/worker/src/adapters/cloudflare/sandbox_egress_gateway.ts -> apps/worker/src/adapters/cloudflare/cloudflare_environment.ts`

## Hyperedges (group relationships)
- **Design system enforcement chain (AGENTS.md → SKILL.md → DESIGN.md → tokens)** — agents_md, _opencode_skill_design_system_skill_md, _opencode_skill_design_system_design_md, _opencode_skill_design_system_design_design_tokens [EXTRACTED 1.00]
- **API → Environment → Tasks → Graders pipeline** — docs_api_agent_readiness_product_brief_md_four_core_primitives, docs_api_agent_readiness_product_brief_md_api_primitive, docs_api_agent_readiness_product_brief_md_environment_primitive, docs_api_agent_readiness_product_brief_md_task_primitive, docs_api_agent_readiness_product_brief_md_grader_primitive [EXTRACTED 1.00]
- **Durable evaluation run protocol (Evaluation → Run → Attempt → GraderResult)** — docs_evaluation_api_architecture_review_html_evaluation, docs_evaluation_api_architecture_review_html_evaluation_run, docs_evaluation_api_architecture_review_html_execution_attempt, docs_evaluation_api_architecture_review_html_grader_result, docs_evaluation_api_architecture_review_html_outbox_pattern, docs_evaluation_api_architecture_review_html_configuration_snapshot [INFERRED 0.85]

## Communities (395 total, 133 thin omitted)

### Community 0 - "egress_recorder.ts"
Cohesion: 0.15
Nodes (17): egressBodyTruncationMarker, encoder, externalPath(), isKnownRegistryOrDevtoolEgress(), isSensitiveQueryKey(), isTextLikeContentType(), knownRegistryHosts, maxEgressPathLength (+9 more)

### Community 1 - "Evaluation API Architecture Review"
Cohesion: 0.24
Nodes (12): 1. What we are building, API Agent Readiness — Product Brief, Recommendations Engine, API Agent Readiness — Technical Design, Queue Design (send IDs not config, retry-safe, idempotent), Evaluation API Architecture Review, Configuration Snapshot (frozen versions per evaluation), Durable Run Protocol (not direct HTTP-to-sandbox) (+4 more)

### Community 2 - "devDependencies"
Cohesion: 0.11
Nodes (19): devDependencies, @anomaly/tear, @cloudflare/workers-types, eslint, @eslint/js, @types/node, @types/pg, typescript (+11 more)

### Community 3 - "specification.ts"
Cohesion: 0.09
Nodes (19): PersistedEvaluationRun, AgentAvailability, buildEnvironmentManifest(), destroyOn, EvaluationExecutionSpecificationInput, EvaluationExecutionSpecificationResolver, EvaluationSpecificationError, EvaluationSpecificationErrorCategory (+11 more)

### Community 4 - "schema.ts"
Cohesion: 0.31
Nodes (16): AgentProfileCredentialSchema, AgentProfileSchema, ApiConnectionSchema, ApiConnectionVersionSchema, ApiSchema, EvaluationOutboxSchema, EvaluationRunAttemptSchema, EvaluationRunResultSchema (+8 more)

### Community 5 - "overview.tsx"
Cohesion: 0.07
Nodes (23): urlFor, ApiCoverage, ApiRow, apis, ApiSummary, buildKpis(), chart, chartMeta (+15 more)

### Community 6 - "scripts"
Cohesion: 0.07
Nodes (29): @neon/config, @neon/env, dependencies, @neon/config, @neon/env, devDependencies, effect, portless (+21 more)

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
Nodes (29): devDependencies, @anomaly/tear, eslint, @eslint/js, @types/node, typescript, typescript-eslint, vitest (+21 more)

### Community 11 - "dependencies"
Cohesion: 0.08
Nodes (25): @adonisjs/auth, @adonisjs/cors, @adonisjs/lucid, @adonisjs/session, @adonisjs/shield, @adonisjs/vite, dependencies, @adonisjs/auth (+17 more)

### Community 13 - "new.tsx"
Cohesion: 0.11
Nodes (20): apps_api_inertia_assets_claude_log, apps_api_inertia_assets_codex_logo, apps_api_inertia_assets_opencode_logo_light, apps_api_inertia_assets_writing, IconName, ApiSummary, AreaOption, areas (+12 more)

### Community 14 - "credential-crypto/package.json"
Cohesion: 0.07
Nodes (27): devDependencies, eslint, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines (+19 more)

### Community 15 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, composite, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, incremental, isolatedModules (+12 more)

### Community 16 - "imports"
Cohesion: 0.10
Nodes (20): imports, #abilities/*, #clients/*, #config/*, #controllers/*, #database/*, #events/*, #exceptions/* (+12 more)

### Community 17 - "dashboard.tsx"
Cohesion: 0.15
Nodes (12): client, apps_api_inertia_css_app, apps_api_inertia_css_dashboard, activeNavItem(), DashboardLayout(), iconPaths, navItems, Layout() (+4 more)

### Community 18 - "provider_model.ts"
Cohesion: 0.12
Nodes (25): validProviderModel, isProviderModelCatalog(), normalizeProviderModelCatalog(), ProviderModelCatalog, ProviderModelCatalogByProvider, ProviderModelCatalogSource, ProviderModelCatalogValidationIssue, serializeProviderModelCatalog() (+17 more)

### Community 19 - "isRecord"
Cohesion: 0.23
Nodes (14): isRecord(), CredentialInjectionTarget, credentialInjectionTargetKey(), CredentialProvisioningSource, credentialProvisioningSources, CredentialProvisioningValidationIssue, findForbiddenCredentialKeys(), isEvaluationCredentialProvisioning() (+6 more)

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

### Community 27 - "api_connection_form.tsx"
Cohesion: 0.15
Nodes (9): ApiConnectionForm(), clientRowErrors(), Preset, presetHeaderName, Row, sandboxHost(), ApiConnectionRoute(), SecretInput() (+1 more)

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
Cohesion: 0.14
Nodes (13): compilerOptions, lib, outDir, tsBuildInfoFile, exclude, extends, include, dist (+5 more)

### Community 34 - "auth.ts"
Cohesion: 0.29
Nodes (5): @adonisjs/auth/types, @adonisjs/core/types, authConfig, Authenticators, EventsList

### Community 36 - "InMemoryEvaluationRunRepository"
Cohesion: 0.12
Nodes (14): HelloWorldSandboxReport, retryMessage, runRecovery(), ClaimedEvaluationRun, ClaimedRetryDispatches, EvaluationRunClaimOutcome, EvaluationRunExecutionPhase, PendingRetryDispatch (+6 more)

### Community 37 - "api_provider.ts"
Cohesion: 0.29
Nodes (5): @adonisjs/core/http, ApiSerializer, HttpContext, serialize, serializer

### Community 38 - "worker/eslint.config.js"
Cohesion: 0.20
Nodes (10): entrypointRestrictions, productionRestrictions, runModuleRestrictions, workerRuntimeModules, boundaryPlugin, workerPorts, cloudflareRuntimeTypes, providerNeutralDomainRules (+2 more)

### Community 40 - "API Agent Readiness Platform — Technical Design"
Cohesion: 0.08
Nodes (25): Agent harness abstraction, API Agent Readiness Platform — Technical Design, Architectural boundary, Cloudflare Sandbox responsibilities, Core model, Dashboard MVP, Evaluation lifecycle, Evaluation Worker decision (+17 more)

### Community 41 - "PostgresEvaluationRunRepository"
Cohesion: 0.11
Nodes (6): claimSeededRun(), runIntegrationTest, PostgresEvaluationRunRepository, message, postgres, validConfigurationSnapshot

### Community 42 - "graphify.js"
Cohesion: 0.40
Nodes (3): IMPORTANT: keep the reminder string free of backticks and $(...) constructs., ref_fs, ref_path

### Community 45 - "Dub — Style Reference"
Cohesion: 0.04
Nodes (44): Agent Prompt Guide, Border-First Elevation Philosophy, Border Radius, Components, CSS Custom Properties, Dashboard Card, Dashboard Table Row, Do (+36 more)

### Community 46 - "environment_materializer.test.ts"
Cohesion: 0.16
Nodes (14): defaultSetupCommandTimeoutMs, EnvironmentMaterialization, EnvironmentMaterializationError, EnvironmentMaterializationErrorCategory, firstLine(), invalidPathAsMaterializationError(), MaterializedSetupCommand, materializeEnvironment() (+6 more)

### Community 47 - "opencode-logo-dark.svg"
Cohesion: 0.83
Nodes (3): Dark Theme Logo Variant, OpenCode Brand Logo, Square Glyph Mark (dark #4B4646 square on light #F1ECEC background)

### Community 48 - "opencode-logo-light.svg"
Cohesion: 0.67
Nodes (3): Inertia Dashboard Branding, Light Theme Logo Variant, OpenCode Brand Logo

### Community 49 - "worker_adapters.ts"
Cohesion: 0.21
Nodes (5): AgentProfileCredentialProvider, AgentProfileEncryption, encryption, key, PostgresAgentProfileCredentialReader

### Community 50 - "AttemptRedactor"
Cohesion: 0.14
Nodes (13): ArtifactRefusalReason, ArtifactSanitizationResult, contentTypeForPath(), contentTypesByExtension, sanitizeArtifact(), strictUtf8, encoder, redactorWithSecret() (+5 more)

### Community 53 - "configuration_snapshot.ts"
Cohesion: 0.09
Nodes (40): CreateEvaluationRequest, CreateEvaluationResponse, EvaluationRunSummary, AgentModelProviderId, EvaluationAgentId, evaluationAgentIds, EvaluationAreaId, evaluationAreaIds (+32 more)

### Community 56 - "sandbox_egress.ts"
Cohesion: 0.33
Nodes (6): causeName(), EgressGateway, hasStrictEgressPolicy(), SandboxEgress, needsTrustedEgressCertificate(), SandboxStartupPolicy

### Community 57 - "AGENTS.md"
Cohesion: 0.08
Nodes (24): Architecture rules, Cloudflare Worker local development (`apps/dispatch-worker`), Commands, Controller vs service boundary (lint-enforced), Conventions, Conventions, Dispatch flow local dev, Evaluation principles (+16 more)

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

### Community 65 - "api-agent-readiness-product-brief.md"
Cohesion: 0.08
Nodes (25): 10. Task progression, 11. Primitive #4 — Graders, 13. Evaluation model, 14. The evaluation lifecycle, 15. Evidence, 16. Agent Readiness Score, 17. Why a single score is not enough, 19. Failure taxonomy (+17 more)

### Community 66 - "API Agent Inspector"
Cohesion: 0.22
Nodes (7): API Agent Inspector, Architectural boundary, Commands, Environment, Getting started, Monorepo layout, Stack

### Community 67 - "run/index.ts"
Cohesion: 0.13
Nodes (13): DispatchWorkerClient, ConsumableClaimOutcome, consume, EvaluationRunConsumptionResult, EvaluationRunExecutorDeps, runLogFields(), RunLogIdentity, dispatchRetry() (+5 more)

### Community 68 - "agents/src/index.ts"
Cohesion: 0.06
Nodes (38): asRecord(), buildCodexExecCommand(), CodexAgentHarness, codexApiKeyPlaceholder, codexExecFlags, codexExecutable, codexStatusFromExitCode(), parseCodexUsage() (+30 more)

### Community 69 - "execution/src/index.ts"
Cohesion: 0.11
Nodes (16): Artifact, cleanupTriggers, EgressRecord, EgressRecordCategory, EgressRecordsDrain, EnvironmentCleanup, EnvironmentCleanupTrigger, EnvironmentHandle (+8 more)

### Community 70 - "connection.tsx"
Cohesion: 0.32
Nodes (4): ApiConnectionView, ApiListItem, ApiSummary, ApiWorkspaceHeader()

### Community 72 - "openrouter_model_catalog.ts"
Cohesion: 0.19
Nodes (21): createdMs(), dedupeByFamily(), familyFromNativeId(), familyRank(), filterByHarness(), flagshipScore(), isExcludedByHints(), isRecord() (+13 more)

### Community 73 - "Cloudflare Worker local development"
Cohesion: 0.15
Nodes (12): Cloudflare account inspection with `pnpm cf-api`, Cloudflare Worker local development, Cloudflare Workers production deploy, Dispatch flow local dev, Hello-world sandbox smoke test (local), Local database migrations and schema drift, Local development runbook, Local logs, traces, and metrics (+4 more)

### Community 75 - "Development phases"
Cohesion: 0.33
Nodes (6): Development phases, Phase 1 — Local vertical slice, Phase 2 — Cloudflare deployment and execution, Phase 3 — Multiple agents and tasks, Phase 4 — Recommendations and reruns, Phase 5 — Continuous testing

### Community 77 - "2. Overview / Home Dashboard"
Cohesion: 0.18
Nodes (11): 2. Overview / Home Dashboard, Agent readiness, APIs monitored, APIs section, Evaluations, Goal, Header area, Issues to fix (+3 more)

### Community 80 - "Provider side"
Cohesion: 0.20
Nodes (10): 1. Add API, 21. MVP scope, 2. Select benchmark, 3. Select agents, 4. Run evaluation, 5. Run deterministic graders, 6. Generate score, 7. Show evidence (+2 more)

### Community 85 - "encryption.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, encryptionConfig, EncryptorsList

### Community 87 - "hash.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, hashConfig, HashersList

### Community 88 - "logger.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, loggerConfig, LoggersList

### Community 89 - "verify.mjs"
Cohesion: 0.06
Nodes (87): checkMap(), featureSlug(), findMatches(), main(), normalizePath(), parseCodeRoutes(), renderFeatureIndex(), renderFeatureMarkdown() (+79 more)

### Community 90 - "dispatch-worker/package.json"
Cohesion: 0.06
Nodes (33): dependencies, @api-agent-inspector/shared, effect, devDependencies, @cloudflare/workers-types, eslint, @eslint/js, typescript (+25 more)

### Community 92 - "31. Key open questions"
Cohesion: 0.25
Nodes (8): 31. Key open questions, Agent harnesses, Environment, Grading, Ground truth, Recommendations, Scoring, Task generation

### Community 93 - "api-agent-readiness-ui-spec.md"
Cohesion: 0.25
Nodes (7): 14. Data and Component Relationships, 15. Product Principles for the UI, 16. Suggested Implementation Order, 1. Application Structure, API Agent Readiness --- UI Specification, Main navigation, Purpose

### Community 94 - "Queue design"
Cohesion: 0.50
Nodes (4): Neon connection management, Queue design, Queue dispatch sequence, Run claims, leases, and execution attempts

### Community 97 - "database.ts"
Cohesion: 0.67
Nodes (3): dbConfig, pgConnection(), requirePg()

### Community 101 - "23. What we should NOT build initially"
Cohesion: 0.29
Nodes (7): 23. What we should NOT build initially, Automatic documentation rewriting, Every coding harness, Generic AI benchmark marketplace, Huge agent leaderboard, Hundreds of tasks per API, LLM-based judging as the foundation

### Community 102 - "newResourceHandler"
Cohesion: 0.25
Nodes (6): newResourceHandler(), TestNewResourceHandlerCreatesResource(), resource, net/http.Request, net/http.ResponseWriter, testing.T

### Community 103 - "devDependencies"
Cohesion: 0.29
Nodes (7): @adonisjs/prettier-config, @adonisjs/tsconfig, devDependencies, @adonisjs/prettier-config, @adonisjs/tsconfig, @types/react, @types/react

### Community 104 - "Configuration sections"
Cohesion: 0.29
Nodes (7): 10. API Detail --- Configuration Tab, Actions, API connection, Authentication, Configuration sections, Evaluation settings, Goal

### Community 105 - "prelude.mjs"
Cohesion: 0.08
Nodes (56): BOOLEAN_FLAGS, commandCheck(), commandResources(), commandVerdict(), hasCitation(), isCitation(), main(), printFinding() (+48 more)

### Community 106 - "recording_artifact_store.ts"
Cohesion: 0.23
Nodes (9): artifactPathSegments(), R2ArtifactStore, sha256Hex(), scope, ArtifactScope, ArtifactStore, SanitizedArtifact, RecordingArtifactStore (+1 more)

### Community 107 - "5. API Detail --- Overview Tab"
Cohesion: 0.29
Nodes (7): 5. API Detail --- Overview Tab, Evaluation history, Goal, Latest evaluation, Readiness dimensions, Readiness score panel, Top issues

### Community 108 - "Design System: API Agent Inspector UI"
Cohesion: 0.29
Nodes (6): App-specific UI, Component recipes, Core aesthetic, Design System: API Agent Inspector UI, Non-negotiable rules, Workflow

### Community 113 - "axios_outbound_http_client.ts"
Cohesion: 0.46
Nodes (5): AxiosOutboundHttpClient, OutboundHttpClient, OutboundHttpMethod, OutboundHttpRequest, OutboundHttpResponse

### Community 115 - "status/evaluation_status.ts"
Cohesion: 0.08
Nodes (35): ArtifactRedactionStatus, artifactRedactionStatuses, ArtifactReference, ArtifactReferenceValidationIssue, isArtifactReference(), normalizeArtifactReference(), serializeArtifactReference(), validate() (+27 more)

### Community 118 - "22. MVP task design"
Cohesion: 0.33
Nodes (6): 22. MVP task design, Task 1 — Create a customer, Task 2 — Create a payment, Task 3 — Handle payment failure, Task 4 — Handle webhook, Task 5 — Complete end-to-end checkout

### Community 119 - "9. Primitive #3 — Tasks"
Cohesion: 0.33
Nodes (6): 9. Primitive #3 — Tasks, Task 1 — Basic API integration, Task 2 — Payment flow, Task 3 — Error handling, Task 4 — Webhooks, Task 5 — End-to-end integration

### Community 120 - "12. Important Interaction Rules"
Cohesion: 0.33
Nodes (6): 12. Important Interaction Rules, Actions, Empty states, Error states, Loading states, Navigation

### Community 121 - "Programmatic evaluation API"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Gotchas, How to get to it (user POV), Programmatic evaluation API, Sub-features

### Community 122 - "Login"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Gotchas, How to get to it (user POV), Login, Sub-features

### Community 123 - "Self-signup"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Gotchas, How to get to it (user POV), Self-signup, Sub-features

### Community 124 - "Evaluation setup form"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Evaluation setup form, Gotchas, How to get to it (user POV), Sub-features

### Community 125 - "ref_vitest"
Cohesion: 0.13
Nodes (11): credentialShapes, dockerfile, workspaceImage, WranglerConfig, WranglerContainer, WranglerImage, environment, plan (+3 more)

### Community 127 - "Overview — Full dashboard (evaluations exist)"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Gotchas, How to get to it (user POV), Overview — Full dashboard (evaluations exist), Sub-features

### Community 128 - "Overview — First evaluation (API, no evaluations)"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Gotchas, How to get to it (user POV), Overview — First evaluation (API, no evaluations), Sub-features

### Community 129 - "Overview — Get started (no API yet)"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Gotchas, How to get to it (user POV), Overview — Get started (no API yet), Sub-features

### Community 130 - "12. Types of graders"
Cohesion: 0.40
Nodes (5): 12.1 Static graders, 12.2 API graders, 12.3 State graders, 12.4 Browser / UI graders, 12. Types of graders

### Community 131 - "5. Core value proposition"
Cohesion: 0.40
Nodes (5): 1. Can agents use my API?, 2. Which agents perform best?, 3. Why do agents fail?, 4. What should I change?, 5. Core value proposition

### Community 132 - "20. MVP dashboard"
Cohesion: 0.40
Nodes (5): 20. MVP dashboard, API detail, Failures, Home, Recommendations

### Community 133 - "27. Long-term product vision"
Cohesion: 0.40
Nodes (5): 27. Long-term product vision, Agent compatibility badge, CI integration, Continuous agent testing, Historical agent-readiness data

### Community 134 - "Features"
Cohesion: 0.13
Nodes (14): Agent profiles (`agents.page`), API connection (sandbox URL and authentication headers) (`apis.connection`), Dashboard shell and sidebar navigation (`shell.sidebar`), Evaluation setup form (`evaluations.new`), Evaluations — list and API map (`evaluations.index`), Feature Map, Features, Login (`auth.login`) (+6 more)

### Community 135 - "Self-Verification: Feature Map + Verification CLI"
Cohesion: 0.11
Nodes (17): Authentication, Cleanup, Doctor, Drive, Evidence, Extending the map, Feature Map format (`feature-map.json`), Flow step verbs (+9 more)

### Community 136 - "index.tsx"
Cohesion: 0.09
Nodes (18): AgentDetail, ApiOption, defaultView, EvaluationRow, EvaluationsIndex(), EvaluationStatus, EvaluationTab, legend (+10 more)

### Community 137 - "dispatch-worker/tsconfig.json"
Cohesion: 0.14
Nodes (13): compilerOptions, outDir, tsBuildInfoFile, types, exclude, extends, include, @cloudflare/workers-types (+5 more)

### Community 139 - "FakeDispatchWorker"
Cohesion: 0.29
Nodes (3): FakeDispatchWorker, fakeDispatchWorkerPort, RecordedDispatchRequest

### Community 141 - "api_connection_headers.ts"
Cohesion: 0.31
Nodes (8): ApiConnectionHeaderFieldErrors, ApiConnectionHeaderInput, apiConnectionHeaderValueMaxLength, ApiConnectionSandboxUrlResult, checkApiConnectionHeader(), isReservedApiConnectionHeaderName(), parseApiConnectionSandboxUrl(), reservedHeaderNames

### Community 142 - "11. Evaluation Run Experience"
Cohesion: 0.40
Nodes (5): 11. Evaluation Run Experience, Evaluation result, Evaluation setup, Goal, Running state

### Community 143 - "3. APIs Screen"
Cohesion: 0.40
Nodes (5): 3. APIs Screen, API list, Empty state, Goal, Header

### Community 144 - "6. API Detail --- Evaluations Tab"
Cohesion: 0.40
Nodes (5): 6. API Detail --- Evaluations Tab, Evaluation detail entry point, Evaluation row, Goal, Main content

### Community 145 - "Production Impact: will this change hurt production?"
Cohesion: 0.18
Nodes (10): 1. Prelude (deterministic, ~200ms, no model), 2. Resolve the affected resources, 3. Build the trajectory ledger, 4. Report, Budget, Known limits — state these, do not paper over them, Production Impact: will this change hurt production?, Rules the prelude enforces (+2 more)

### Community 146 - "7. API Detail --- Tasks Tab"
Cohesion: 0.40
Nodes (5): 7. API Detail --- Tasks Tab, Goal, Task actions, Task list, Task states

### Community 147 - "8. API Detail --- Failures Tab"
Cohesion: 0.40
Nodes (5): 8. API Detail --- Failures Tab, Failure detail, Failure list, Failure overview, Goal

### Community 148 - "orchestrator.test.ts"
Cohesion: 0.09
Nodes (14): EvaluationRunOrchestrationError, agentProfileEntry, BlockingHarness, build(), claimFor(), completedAgentResult, EgressRecordingHarness, FakeGrader (+6 more)

### Community 149 - "features/README.md"
Cohesion: 0.50
Nodes (3): API Agent Inspector verification map, Baseline preconditions, Features

### Community 150 - "graders/src/index.test.ts"
Cohesion: 0.11
Nodes (17): classifyAgentRunFailure(), FailureCategory, Grader, GraderEvidence, GraderInput, GraderInputMappingError, GraderInputMappingRequest, GraderResult (+9 more)

### Community 151 - "list_evaluations_service.ts"
Cohesion: 0.13
Nodes (15): AgentDetail, agentNames, AgentTaskOutcome, areaLabels, displayStatuses, EvaluationDisplayStatus, evaluationListLimit, EvaluationListRow (+7 more)

### Community 152 - "Dashboard shell and sidebar navigation"
Cohesion: 0.33
Nodes (5): Dashboard shell and sidebar navigation, Driving it with self-verification, Gotchas, How to get to it (user POV), Sub-features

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

### Community 179 - "18. Recommendations engine"
Cohesion: 0.50
Nodes (4): 18. Recommendations engine, Critical, High impact, Medium

### Community 186 - "sandbox_egress_record_store.ts"
Cohesion: 0.22
Nodes (8): EgressRecordMeta, emptyMeta, recordKey(), SandboxEgressRecordStore, admitEgressRecord(), egressRecordByteSize(), EgressRecordCounts, EgressRecordOutcome

### Community 187 - "orchestrator.ts"
Cohesion: 0.12
Nodes (34): collectWorkspaceArtifacts(), storeArtifacts(), splitEgressRecords(), agentLogArtifacts(), artifactScope(), assertInjectionHostsMatchConnection(), AttemptDeps, AttemptSpecification (+26 more)

### Community 188 - "evaluation_task_definition.ts"
Cohesion: 0.10
Nodes (36): validPin, validProviderModelCatalog, validTargetConfiguration, validTaskDefinition, isImmutableVersionPin(), mutableReferenceAliases, normalizeImmutableVersionPin(), PinValidationIssue (+28 more)

### Community 189 - "api_connection_service.ts"
Cohesion: 0.11
Nodes (12): ApiConnectionInsecureError, ApiConnectionRequiredError, ApiConnectionService, ApiConnectionStorageError, ApiConnectionUnusableError, ApiConnectionValidationError, CurrentApiConnection, nonTerminalRunStatuses (+4 more)

### Community 191 - "redaction.ts"
Cohesion: 0.33
Nodes (9): authorizationValue, RedactedError, redactEnvironmentVariables(), redactError(), redactEvidenceValue(), redactSecretText(), replaceKnownSecrets(), secretAssignment (+1 more)

### Community 192 - "13. Responsive Behavior"
Cohesion: 0.50
Nodes (4): 13. Responsive Behavior, Desktop, Mobile, Tablet

### Community 193 - "4. API Detail Screen"
Cohesion: 0.50
Nodes (4): 4. API Detail Screen, API header / hero, API tabs, Goal

### Community 194 - "evaluation_observed_evidence.ts"
Cohesion: 0.13
Nodes (24): ArtifactDiagnostic, ArtifactDiagnosticReason, artifactDiagnosticReasons, isEvaluationObservedEvidence(), normalizeEvaluationObservedEvidence(), ObservedApiInteraction, ObservedCommand, ObservedDependency (+16 more)

### Community 195 - "9. API Detail --- Recommendations Tab"
Cohesion: 0.50
Nodes (4): 9. API Detail --- Recommendations Tab, Goal, Recommendation detail, Recommendation list

### Community 198 - "sandbox_startup_policy.ts"
Cohesion: 0.38
Nodes (6): resolveSandboxInstanceType(), SANDBOX_CONTAINER_INSTANCE, SANDBOX_INSTANCE_CAPACITIES, SandboxInstanceCapacity, SandboxInstanceType, startupPolicyFrom()

### Community 199 - "hello_world_sandbox_run.ts"
Cohesion: 0.09
Nodes (26): claim, CloudflareHelloWorldSandboxEnvironment, noopCredentialProvider, runHelloWorldSandbox(), fetch(), agentProfileEntry, claim, message (+18 more)

### Community 201 - "dependencies"
Cohesion: 0.12
Nodes (17): @api-agent-inspector/graders, dependencies, @api-agent-inspector/agents, @api-agent-inspector/credential-crypto, @api-agent-inspector/execution, @api-agent-inspector/graders, @api-agent-inspector/shared, @cloudflare/sandbox (+9 more)

### Community 202 - "API connection (sandbox URL and authentication headers)"
Cohesion: 0.33
Nodes (5): API connection (sandbox URL and authentication headers), Driving it with self-verification, Gotchas, How to get to it (user POV), Sub-features

### Community 213 - "api_connection_resolver.ts"
Cohesion: 0.13
Nodes (12): PostgresApiConnectionReader, ApiConnectionEncryption, ApiConnectionHeader, ApiConnectionReader, ApiConnectionResolver, ApiConnectionUnreadableMode, parseHeaders(), StoredApiConnectionVersion (+4 more)

### Community 226 - "GraderResult (pass/fail/partial + evidence refs)"
Cohesion: 0.67
Nodes (3): Evidence as First-Class Concept, Grader Interface (GraderInput → GraderResult), GraderResult (pass/fail/partial + evidence refs)

### Community 227 - "worker/package.json"
Cohesion: 0.25
Nodes (7): engines, node, main, name, private, type, version

### Community 228 - "AgentProfilesService"
Cohesion: 0.14
Nodes (5): AgentCredentialEncryptionError, AgentProfileInUseError, AgentProfilesService, AgentProfileValidationError, SaveAgentProfileInput

### Community 255 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, deploy, dev, dev:hello-world, lint, test, test:tear (+1 more)

### Community 258 - "provider_catalog_config.ts"
Cohesion: 0.14
Nodes (18): agentModelProviderIds, anthropicCurated, CatalogRankKey, catalogRankKeys, FlagshipHints, googleCurated, isProviderCatalogConfig(), normalizeProviderCatalogConfig() (+10 more)

### Community 272 - "ApiConnection"
Cohesion: 0.40
Nodes (3): ApiConnection, column, dateTime

### Community 277 - "sandbox_egress_gateway.perf.test.ts"
Cohesion: 0.18
Nodes (4): cases, PerfCase, Recorder, targetCredential

### Community 292 - "ExecutionEnvironment"
Cohesion: 0.18
Nodes (3): CreateEnvironmentInput, ExecutionEnvironment, SandboxResourceRequest

### Community 293 - "WebSocket Servers"
Cohesion: 0.50
Nodes (4): Client must reconnect, Heartbeat (keep the socket alive), Keeping clients in sync across isolates (do not skip this), WebSocket Servers

### Community 297 - "create_evaluation_service.ts"
Cohesion: 0.29
Nodes (4): CreateEvaluationService, EvaluationSelectionError, pin(), taskKeysByArea

### Community 299 - "Logging"
Cohesion: 0.14
Nodes (13): 1. Tests (always), 2. A real trail (for any change that touches a flow), Adding a new step, API (`apps/api`, AdonisJS + Pino), Current event catalog, Evaluation Worker run steps, Gotchas, How to log in each runtime (+5 more)

### Community 301 - "EvaluationSandboxDurableObject"
Cohesion: 0.17
Nodes (3): CloudflareEvaluationWorkerEnvironment, assertOutboundHeaderTarget(), EvaluationSandboxDurableObject

### Community 302 - "credential-crypto/tsconfig.json"
Cohesion: 0.14
Nodes (13): compilerOptions, lib, outDir, tsBuildInfoFile, exclude, extends, include, dist (+5 more)

### Community 303 - "cf-api.mjs"
Cohesion: 0.38
Nodes (11): cf(), fail(), main(), parseArgs(), printResult(), resolveAccount(), resolveToken(), tokenFromWranglerCli() (+3 more)

### Community 306 - "evaluation_sandbox_durable_object.test.ts"
Cohesion: 0.11
Nodes (6): createContainer(), createContext(), createObject(), execCalls, gatewayTarget, StorageMock

### Community 307 - "api/package.json"
Cohesion: 0.15
Nodes (12): engines, node, hotHook, boundaries, license, name, prettier, private (+4 more)

### Community 308 - "AgentProfilesController"
Cohesion: 0.24
Nodes (3): AgentProfilesController, catalogFor(), profileFailureMessage()

### Community 310 - "Evaluations — list and API map"
Cohesion: 0.33
Nodes (5): Driving it with self-verification, Evaluations — list and API map, Gotchas, How to get to it (user POV), Sub-features

### Community 312 - "validators/agent_profile.ts"
Cohesion: 0.40
Nodes (4): createAgentProfileValidator, profileFields, testAgentProfileConnectionValidator, updateAgentProfileValidator

### Community 313 - "credential-crypto/src/index.ts"
Cohesion: 0.18
Nodes (17): associatedData(), createSecretKeyring(), decodeBase64(), decodeKey(), decoder, decryptSecret(), defaultEncryptionKeyId, encodeBase64() (+9 more)

### Community 314 - "catalog/index.ts"
Cohesion: 0.17
Nodes (12): BuiltinHelloWorldGrader, builtinHelloWorldCommand, BuiltinHelloWorldHarness, builtinInstructionsPath, builtinGraderId, builtinGraderPin, builtinTaskCatalog, builtinTaskKeys (+4 more)

### Community 315 - "InMemoryExecutionEnvironment"
Cohesion: 0.08
Nodes (12): environmentManifest, fixtureRepositoryPath, loadRepositoryFixture(), runStaticEvaluation(), StaticFixtureAgentHarness, StaticResourceCreationGrader, targetConfiguration, taskDefinition (+4 more)

### Community 316 - "list_recent_evaluations_service.ts"
Cohesion: 0.40
Nodes (4): EvaluationStatusDisplay, evaluationStatusLabels, formatDuration(), ListRecentEvaluationsService

### Community 317 - "scripts"
Cohesion: 0.22
Nodes (9): scripts, build, dev, dev:portless, format, lint, start, test (+1 more)

### Community 318 - "agent_profiles.spec.ts"
Cohesion: 0.20
Nodes (4): FakeCatalogHttpClient, FakeOutboundHttpClient, profileInput, tokens

### Community 319 - "openrouter_model_catalog_service.ts"
Cohesion: 0.16
Nodes (7): buildCuratedCatalogs(), CatalogSnapshot, CatalogState, clearOpenRouterCatalogCache(), OpenRouterCatalogCache, OpenRouterModelCatalogService, sharedCache

### Community 320 - "AgentProfile"
Cohesion: 0.29
Nodes (4): AgentProfile, beforeCreate, column, dateTime

### Community 322 - "Agent profiles"
Cohesion: 0.33
Nodes (5): Agent profiles, Driving it with self-verification, Gotchas, How to get to it (user POV), Sub-features

### Community 323 - "AgentProfileCredential"
Cohesion: 0.50
Nodes (3): AgentProfileCredential, column, dateTime

### Community 331 - "dispatch-worker/src/index.ts"
Cohesion: 0.15
Nodes (15): makeCloudflareQueueLayer(), QueueBinding, Dispatcher, Env, handleRequest, isAuthorized(), json(), makeRuntime() (+7 more)

### Community 339 - "agent_profile_catalog.ts"
Cohesion: 0.25
Nodes (5): AgentProfileOption, agentProfileOptions, harnesses, ModelProvider, modelProviders

### Community 342 - "evaluation_sandbox_durable_object.ts"
Cohesion: 0.43
Nodes (3): gatewayTarget, normalizeWorkspacePath(), WORKSPACE

### Community 345 - "ApiConnectionVersion"
Cohesion: 0.50
Nodes (3): ApiConnectionVersion, column, dateTime

### Community 352 - "validators/evaluation.ts"
Cohesion: 0.50
Nodes (3): createEvaluationValidator, immutableVersionPin, sharedPins

### Community 356 - "sandbox_egress_gateway.ts"
Cohesion: 0.24
Nodes (11): addSecretForms(), FinalizedSnippet, finalizeSnippet(), longestSecretBytes(), redact(), SandboxEgressCredential, SandboxEgressGateway, secretValues() (+3 more)

### Community 358 - "agent_models_catalog.spec.ts"
Cohesion: 0.22
Nodes (3): FakeCatalogHttp, FakeConnectionHttp, tokens

### Community 365 - "evidence_redaction.test.ts"
Cohesion: 0.11
Nodes (13): agentProfileEntry, claim, connection, EchoingGrader, EchoingHarness, pin(), planted, pngWithSecretInMetadata() (+5 more)

### Community 369 - "form.tsx"
Cohesion: 0.20
Nodes (14): AgentProfileOption, AgentProfileView, ProviderCatalogByProvider, ProviderModel, ProviderModelCatalog, AgentProfileForm(), applySelection(), changeAgent() (+6 more)

### Community 374 - "execution/src/index.test.ts"
Cohesion: 0.25
Nodes (7): EnvironmentManifest, isEnvironmentManifest(), normalizeEnvironmentManifest(), normalizeRepository(), serializeEnvironmentManifest(), manifest, target

### Community 375 - "artifact_collection.ts"
Cohesion: 0.21
Nodes (9): ArtifactSink, CollectedArtifacts, FencedArtifactStore, leaseFencedArtifactStore(), encoder, environment, fencedRecording(), scope (+1 more)

### Community 376 - "sandbox_image_pins.ts"
Cohesion: 0.31
Nodes (7): normalizeRuntimeReference(), parseGoVersion(), SANDBOX_IMAGE_PINS, SandboxImageBuildVars, SandboxImagePins, sandboxRuntimeMatchesPin(), runtimePin

### Community 377 - "EvaluationCredentialProvider"
Cohesion: 0.12
Nodes (13): ApiConnectionCredentialProvider, resolved, withAgentProfileCredential(), BuiltinMockCredentialProvider, builtinMockCredentialValue, CredentialProvisioningError, CredentialProvisioningFailureCategory, CredentialSecretDestination (+5 more)

### Community 378 - "executeClaim"
Cohesion: 0.16
Nodes (15): attemptTeardownReserveMs, failureEvidenceBudgetMs, leaseRenewalIntervalMs(), maxAttemptBudgetMs, queueInvocationLimitMs, runLeaseDurationSeconds, EvaluationRunLeaseLost, renewLeaseUntilLost() (+7 more)

### Community 379 - "workspace_paths.ts"
Cohesion: 0.43
Nodes (5): canonicalSegments(), resolveWorkingDirectory(), resolveWorkspacePath(), translateWorkspacePathError(), WorkspacePathError

### Community 380 - "agents/index.tsx"
Cohesion: 0.36
Nodes (5): isRunnableProfile(), AgentsIndex(), catalogModelFor(), freshnessLabel(), lastUsedLabel()

### Community 381 - "logging_catalog.test.ts"
Cohesion: 0.28
Nodes (7): knownUntestedEvents, loggedEvents(), loggingDoc, sourceFiles(), sourceRoot, testSource(), thisFile

### Community 383 - "main.ts"
Cohesion: 0.26
Nodes (8): createCloudflareWorkerAdapters(), EvaluationRunBatch, EvaluationRunQueueDelivery, handleBatch(), recoverRuns(), runQueueBatch(), runRecovery(), RunExecutor

### Community 384 - "validateEnvironmentManifest"
Cohesion: 0.48
Nodes (7): isRecord(), validateCommands(), validateEnvironmentManifest(), validatePath(), validateRelativePath(), validateRepositoryFiles(), validateText()

### Community 385 - "postgres_evaluation_run_repository.ts"
Cohesion: 0.19
Nodes (10): activeRunStatuses, AttemptRow, OutboxRow, RecoveryRow, RunRow, terminalRunStatuses, deriveEvaluationStatus(), decodeEvaluationRunQueueMessage (+2 more)

### Community 386 - "evaluation_run_executor.test.ts"
Cohesion: 0.12
Nodes (9): runHelloWorld(), claim, completedResult, message, EvaluationRunExecutor, RunOrchestrator, EvaluationRunExecution, CapturedRunStep (+1 more)

### Community 387 - "sandbox_resources.ts"
Cohesion: 0.47
Nodes (3): assertSandboxResourceRequest(), requestFields, SandboxResourceLimitsError

### Community 389 - "builtin_catalog.integration.test.ts"
Cohesion: 0.21
Nodes (8): ApiConnectionFailureReason, ApiConnectionResolutionError, ResolvedApiConnection, buildClaim(), codexStdout, snapshotWithFreshCredential(), fakeApiConnection, FakeApiConnectionResolver

### Community 390 - "credentialed_evaluation_fixture.integration.test.ts"
Cohesion: 0.14
Nodes (9): CredentialedApiFixture, credentialProvisioning, environmentManifest, expectedScope, FakeAuthenticatedAgentHarness, FakeAuthenticatedResourceGrader, fixtureTime, targetConfiguration (+1 more)

### Community 391 - "attempt_redactor.tear.ts"
Cohesion: 0.22
Nodes (5): Act, RedactorApp, redactorHost, Snap, State

### Community 392 - "SandboxCredentialStore"
Cohesion: 0.28
Nodes (3): OutboundCredentialRule, outboundRuleKey(), SandboxCredentialStore

### Community 393 - "shared/src/index.ts"
Cohesion: 0.40
Nodes (4): DispatchEvaluationRequest, dispatchRequestPath, DispatchRunRequest, EvaluationRunQueueMessage

## Ambiguous Edges - Review These
- `Recommendations Engine` → `Configuration Snapshot (frozen versions per evaluation)`  [AMBIGUOUS]
  docs/evaluation-api-architecture-review.html · relation: conceptually_related_to
- `OpenCode Brand Logo` → `opencode-logo-dark.svg`  [AMBIGUOUS]
  apps/api/inertia/assets/opencode-logo-dark.svg · relation: rationale_for

## Knowledge Gaps
- **1413 isolated node(s):** `$schema`, `.opencode/plugins/graphify.js`, `type`, `url`, `BOOLEAN_FLAGS` (+1408 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **133 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Recommendations Engine` and `Configuration Snapshot (frozen versions per evaluation)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `OpenCode Brand Logo` and `opencode-logo-dark.svg`?**
  _Edge tagged AMBIGUOUS (relation: rationale_for) - confidence is low._
- **Why does `ApiConnectionResolver` connect `api_connection_resolver.ts` to `worker_adapters.ts`, `orchestrator.ts`?**
  _High betweenness centrality (0.004) - this node is a cross-community bridge._
- **Why does `EvaluationRunExecutor` connect `evaluation_run_executor.test.ts` to `worker_adapters.ts`, `run/index.ts`, `main.ts`, `hello_world_sandbox_run.ts`?**
  _High betweenness centrality (0.003) - this node is a cross-community bridge._
- **What connects `$schema`, `.opencode/plugins/graphify.js`, `type` to the rest of the system?**
  _1413 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `devDependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Should `specification.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09462365591397849 - nodes in this community are weakly interconnected._