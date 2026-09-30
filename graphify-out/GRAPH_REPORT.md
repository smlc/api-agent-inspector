# Graph Report - api-agent-inspector  (2026-09-30)

## Corpus Check
- 161 files · ~56,308 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1140 nodes · 1269 edges · 155 communities (89 shown, 66 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 36 edges (avg confidence: 0.78)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `592dd96c`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- EvaluationsController
- API Agent Readiness — Technical Design
- worker/package.json
- SessionController
- schema.ts
- overview.tsx
- devDependencies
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
- shared/src/index.ts
- encryption.ts
- bootstrap.ts
- tasks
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
- index.spec.ts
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
- evaluation_run_consumer.ts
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
- eslint
- eslint-plugin-react
- eslint-plugin-react-hooks
- eslint-plugin-boundaries
- cloudflare_queue.ts
- @japa/assert
- @japa/plugin-adonisjs
- @japa/runner
- pino-pretty
- @poppinss/ts-exec
- prettier
- axios_outbound_http_client.ts
- @types/node
- @types/react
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
- packages_shared_dist_src_index
- @adonisjs/prettier-config
- @japa/browser-client
- dispatch-worker/src/index.ts
- @adonisjs/tsconfig
- validators/evaluation.ts
- create_evaluation_service.ts
- @japa/api-client
- @adonisjs/assembler

## God Nodes (most connected - your core abstractions)
1. `imports` - 20 edges
2. `compilerOptions` - 19 edges
3. `API Agent Readiness — Technical Design` - 17 edges
4. `main()` - 10 edges
5. `runFlow()` - 10 edges
6. `commandFeature()` - 10 edges
7. `main()` - 10 edges
8. `Self-Verification: Feature Map + Verification CLI` - 10 edges
9. `Evaluation API Architecture Review` - 10 edges
10. `commandShot()` - 9 edges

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

## Communities (155 total, 66 thin omitted)

### Community 1 - "API Agent Readiness — Technical Design"
Cohesion: 0.08
Nodes (42): DESIGN.md — Dub Style Reference, design-system SKILL.md, Graphify Knowledge Graph, Public ID Convention (public_id + nanoid), Two-Runner Testing Strategy (Japa vs Vitest), Three-Plane Architecture (Control / Orchestrator / Execution), UI Validation Visual Feedback Loop (portless + Playwright), API Agent Readiness — Product Brief (+34 more)

### Community 2 - "worker/package.json"
Cohesion: 0.04
Nodes (44): @api-agent-inspector/agents, @api-agent-inspector/execution, @api-agent-inspector/graders, dependencies, @api-agent-inspector/agents, @api-agent-inspector/execution, @api-agent-inspector/graders, @api-agent-inspector/shared (+36 more)

### Community 4 - "schema.ts"
Cohesion: 0.44
Nodes (10): ApiSchema, EvaluationOutboxSchema, EvaluationRunSchema, EvaluationRunStatusHistorySchema, EvaluationSchema, EvaluationStatusHistorySchema, TenantSchema, UserSchema (+2 more)

### Community 5 - "overview.tsx"
Cohesion: 0.07
Nodes (18): ApiRow, apis, ApiSummary, chart, chartMeta, EvaluationRow, Issue, issues (+10 more)

### Community 6 - "devDependencies"
Cohesion: 0.29
Nodes (7): @adonisjs/eslint-config, devDependencies, @adonisjs/eslint-config, hot-hook, @types/luxon, hot-hook, @types/luxon

### Community 7 - "agents/package.json"
Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 8 - "execution/package.json"
Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 9 - "graders/package.json"
Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 10 - "shared/package.json"
Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 11 - "dependencies"
Cohesion: 0.04
Nodes (49): @adonisjs/auth, @adonisjs/core, @adonisjs/cors, @adonisjs/inertia, @adonisjs/lucid, @adonisjs/session, @adonisjs/shield, @adonisjs/static (+41 more)

### Community 13 - "new.tsx"
Cohesion: 0.11
Nodes (17): apps_api_inertia_assets_claude_log, apps_api_inertia_assets_codex_logo, apps_api_inertia_assets_opencode_logo_light, apps_api_inertia_assets_writing, IconName, AgentOption, agents, ApiSummary (+9 more)

### Community 14 - "scripts"
Cohesion: 0.09
Nodes (21): devDependencies, effect, portless, prettier, turbo, typescript, effect, prettier (+13 more)

### Community 15 - "compilerOptions"
Cohesion: 0.10
Nodes (20): ES2023, compilerOptions, composite, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, incremental (+12 more)

### Community 16 - "imports"
Cohesion: 0.05
Nodes (41): engines, node, hotHook, boundaries, imports, #abilities/*, #clients/*, #config/* (+33 more)

### Community 17 - "app.tsx"
Cohesion: 0.24
Nodes (7): apps_api_adonisjs_client_registry_index, apps_api_adonisjs_client_registry_index_registry, client, urlFor, apps_api_inertia_css_app, Layout(), ref_generated_data

### Community 18 - "shared/src/index.ts"
Cohesion: 0.10
Nodes (20): CreateEvaluationRequest, CreateEvaluationResponse, DispatchEvaluationRequest, dispatchRequestPath, DispatchRunRequest, EvaluationAgentId, evaluationAgentIds, EvaluationAreaId (+12 more)

### Community 19 - "encryption.ts"
Cohesion: 0.50
Nodes (3): @adonisjs/core/types, encryptionConfig, EncryptorsList

### Community 20 - "bootstrap.ts"
Cohesion: 0.12
Nodes (6): APP_ROOT, APP_ROOT, APP_ROOT, plugins, runnerHooks, ref_node_net

### Community 21 - "tasks"
Cohesion: 0.13
Nodes (17): .adonisjs/**, ^build, dependsOn, outputs, cache, persistent, dist/**, $schema (+9 more)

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

### Community 41 - "index.spec.ts"
Cohesion: 0.33
Nodes (3): Env, SendBatch, validPayload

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

### Community 67 - "evaluation_run_consumer.ts"
Cohesion: 0.09
Nodes (18): EvaluationRunConsumer, getSafeErrorCode(), LoadedEvaluationRun, consumeMessages, makeRuntime(), decodeEvaluationRunQueueMessage, evaluationRunQueueMessageSchema, parseEvaluationRunQueueMessage() (+10 more)

### Community 89 - "verify.mjs"
Cohesion: 0.08
Nodes (59): checkMap(), findMatches(), main(), normalizePath(), parseCodeRoutes(), renderMarkdown(), renderToDisk(), resolveFeatureRef() (+51 more)

### Community 90 - "dispatch-worker/package.json"
Cohesion: 0.06
Nodes (33): dependencies, @api-agent-inspector/shared, effect, devDependencies, @cloudflare/workers-types, eslint, @eslint/js, typescript (+25 more)

### Community 106 - "cloudflare_queue.ts"
Cohesion: 0.52
Nodes (4): QueueBinding, QueueMessageRequest, QueuePublisher, QueuePublishError

### Community 113 - "axios_outbound_http_client.ts"
Cohesion: 0.46
Nodes (5): AxiosOutboundHttpClient, OutboundHttpClient, OutboundHttpMethod, OutboundHttpRequest, OutboundHttpResponse

### Community 134 - "Features"
Cohesion: 0.17
Nodes (11): Dashboard shell and sidebar navigation (`shell.sidebar`), Evaluation setup form (`evaluations.new`), Feature Map, Features, Login (`auth.login`), Overview — First evaluation (API, no evaluations) (`overview.first-evaluation`), Overview — Full dashboard (evaluations exist) (`overview.dashboard`), Overview — Get started (no API yet) (`overview.get-started`) (+3 more)

### Community 135 - "Self-Verification: Feature Map + Verification CLI"
Cohesion: 0.14
Nodes (13): Authentication, Evidence bundle, Extending the map, Feature Map format (`feature-map.json`), Flow step verbs, Gotchas (learned the hard way), Layer boundary checks (controller vs service), Maintaining the map (+5 more)

### Community 136 - "list_recent_evaluations_service.ts"
Cohesion: 0.22
Nodes (6): EvaluationStatusDisplay, evaluationStatusLabels, formatDuration(), ListRecentEvaluationsService, TransitionEvaluationStatusService, packages_shared_dist_src_index_evaluationstatus

### Community 137 - "dispatch-worker/tsconfig.json"
Cohesion: 0.14
Nodes (13): compilerOptions, outDir, tsBuildInfoFile, types, exclude, extends, include, @cloudflare/workers-types (+5 more)

### Community 139 - "FakeDispatchWorker"
Cohesion: 0.29
Nodes (3): FakeDispatchWorker, fakeDispatchWorkerPort, RecordedDispatchRequest

### Community 144 - "packages_shared_dist_src_index"
Cohesion: 0.22
Nodes (4): DispatchEvaluationService, TransitionEvaluationRunStatusService, packages_shared_dist_src_index, packages_shared_dist_src_index_evaluationrunstatus

### Community 148 - "dispatch-worker/src/index.ts"
Cohesion: 0.36
Nodes (8): makeCloudflareQueueLayer(), Dispatcher, handleRequest, isAuthorized(), json(), makeRuntime(), parseDispatchRequest(), timingSafeEqual()

### Community 150 - "validators/evaluation.ts"
Cohesion: 0.33
Nodes (5): createEvaluationValidator, packages_shared_dist_src_index_evaluationagentids, packages_shared_dist_src_index_evaluationareaids, packages_shared_dist_src_index_evaluationauthmethods, packages_shared_dist_src_index_webhooktriggers

### Community 151 - "create_evaluation_service.ts"
Cohesion: 0.22
Nodes (5): CreateEvaluationService, taskKeysByArea, SubmitEvaluationService, packages_shared_dist_src_index_createevaluationrequest, packages_shared_dist_src_index_evaluationareaid

## Ambiguous Edges - Review These
- `Recommendations Engine` → `Configuration Snapshot (frozen versions per evaluation)`  [AMBIGUOUS]
  docs/evaluation-api-architecture-review.html · relation: conceptually_related_to
- `OpenCode Brand Logo` → `opencode-logo-dark.svg`  [AMBIGUOUS]
  apps/api/inertia/assets/opencode-logo-dark.svg · relation: rationale_for

## Knowledge Gaps
- **452 isolated node(s):** `$schema`, `.opencode/plugins/graphify.js`, `type`, `url`, `HERE` (+447 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **66 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Recommendations Engine` and `Configuration Snapshot (frozen versions per evaluation)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `OpenCode Brand Logo` and `opencode-logo-dark.svg`?**
  _Edge tagged AMBIGUOUS (relation: rationale_for) - confidence is low._
- **Why does `devDependencies` connect `devDependencies` to `imports`, `@adonisjs/prettier-config`, `@japa/browser-client`, `@adonisjs/tsconfig`, `@japa/api-client`, `@adonisjs/assembler`, `csrf`, `eslint`, `eslint-plugin-react`, `eslint-plugin-react-hooks`, `eslint-plugin-boundaries`, `@japa/assert`, `@japa/plugin-adonisjs`, `@japa/runner`, `pino-pretty`, `@poppinss/ts-exec`, `prettier`, `@types/node`, `@types/react`, `@types/react-dom`, `typescript`, `vite`, `@vitejs/plugin-react`, `youch`?**
  _High betweenness centrality (0.014) - this node is a cross-community bridge._
- **Why does `dependencies` connect `dependencies` to `imports`?**
  _High betweenness centrality (0.012) - this node is a cross-community bridge._
- **What connects `$schema`, `.opencode/plugins/graphify.js`, `type` to the rest of the system?**
  _452 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `API Agent Readiness — Technical Design` be split into smaller, more focused modules?**
  _Cohesion score 0.08350951374207188 - nodes in this community are weakly interconnected._
- **Should `worker/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.044444444444444446 - nodes in this community are weakly interconnected._