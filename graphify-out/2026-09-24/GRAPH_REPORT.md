# Graph Report - api-agent-inspector (2026-09-23)

## Corpus Check

- Corpus is ~33,927 words - fits in a single context window. You may not need a graph.

## Summary

- 828 nodes · 1093 edges · 72 communities (45 shown, 27 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 34 edges (avg confidence: 0.83)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)

- Evaluations Controller
- Product Docs & Conventions
- Worker Package Config
- Auth & Account Controllers
- API App Package Meta
- Dashboard Overview Page
- API Dev Dependencies
- Agents Package Config
- Execution Package Config
- Graders Package Config
- Shared Package Config
- API Runtime Dependencies
- New Evaluation Page & Assets
- Root Package & Scripts
- Base TypeScript Config
- Adonis Import Aliases
- Inertia App Bootstrap
- Shared Evaluation Contracts
- Adonis Config Files
- Bin Entry Points
- Turborepo Tasks
- Inertia Middleware & Transformers
- API Test Bootstrap
- Inertia TSConfig
- API NPM Scripts
- Auth Middleware
- API TSConfig
- Worker TSConfig
- Agents TSConfig
- Execution TSConfig
- Graders TSConfig
- Shared TSConfig
- Auth Config
- Auth Pages
- Dashboard Layout & Nav
- API Serializer Provider
- Package ESLint Configs
- Vite Config
- Worker & Package Tests
- Graphify Opencode Plugin
- Design System Principles
- Exception Handler
- Hash Config
- Logger Config
- OpenCode Dark Logo
- OpenCode Light Logo
- Inertia Type Definitions
- Routes & Controllers Registry
- Container Bindings Middleware
- Silent Auth Middleware
- CORS Config
- Shield Config
- Static Config
- Codex Logo
- Writing Icon
- Opencode Project Config
- API ESLint Config
- Node Engine Requirement
- Hot Hook Boundaries

## God Nodes (most connected - your core abstractions)

1. `@adonisjs/core` - 35 edges
2. `imports` - 19 edges
3. `@adonisjs/lucid` - 19 edges
4. `compilerOptions` - 19 edges
5. `API Agent Readiness — Technical Design` - 17 edges
6. `@adonisjs/inertia` - 12 edges
7. `Api` - 11 edges
8. `User` - 10 edges
9. `CreateEvaluationService` - 10 edges
10. `Evaluation API Architecture Review` - 10 edges

## Surprising Connections (you probably didn't know these)

- `Two-Runner Testing Strategy (Japa vs Vitest)` --conceptually_related_to--> `Node.js Evaluation Worker (orchestrator)` [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md
- `UI Validation Visual Feedback Loop (portless + Playwright)` --conceptually_related_to--> `design-system SKILL.md` [INFERRED]
  AGENTS.md → .opencode/skill/design-system/SKILL.md
- `Public ID Convention (public_id + nanoid)` --conceptually_related_to--> `Evaluation Resource (immutable parent request)` [INFERRED]
  AGENTS.md → docs/evaluation-api-architecture-review.html
- `Three-Plane Architecture (Control / Orchestrator / Execution)` --rationale_for--> `AdonisJS Control Plane` [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md
- `Three-Plane Architecture (Control / Orchestrator / Execution)` --conceptually_related_to--> `Node.js Evaluation Worker (orchestrator)` [INFERRED]
  AGENTS.md → docs/api-agent-readiness-technical-design-updated.md

## Import Cycles

- None detected.

## Hyperedges (group relationships)

- **API → Environment → Tasks → Graders pipeline** — docs_api_agent_readiness_product_brief_md_four_core_primitives, docs_api_agent_readiness_product_brief_md_api_primitive, docs_api_agent_readiness_product_brief_md_environment_primitive, docs_api_agent_readiness_product_brief_md_task_primitive, docs_api_agent_readiness_product_brief_md_grader_primitive [EXTRACTED 1.00]
- **Durable evaluation run protocol (Evaluation → Run → Attempt → GraderResult)** — docs_evaluation_api_architecture_review_html_evaluation, docs_evaluation_api_architecture_review_html_evaluation_run, docs_evaluation_api_architecture_review_html_execution_attempt, docs_evaluation_api_architecture_review_html_grader_result, docs_evaluation_api_architecture_review_html_outbox_pattern, docs_evaluation_api_architecture_review_html_configuration_snapshot [INFERRED 0.85]
- **Design system enforcement chain (AGENTS.md → SKILL.md → DESIGN.md → tokens)** — agents_md, _opencode_skill_design_system_skill_md, _opencode_skill_design_system_design_md, _opencode_skill_design_system_design_design_tokens [EXTRACTED 1.00]

## Communities (72 total, 27 thin omitted)

### Community 0 - "Evaluations Controller"

Cohesion: 0.06
Nodes (43): asArray(), EvaluationsController, EvaluationStatusDisplay, evaluationStatusLabels, formatDuration(), formatEvaluationStatus(), serializeStatusPeriod(), Api (+35 more)

### Community 1 - "Product Docs & Conventions"

Cohesion: 0.08
Nodes (42): DESIGN.md — Dub Style Reference, design-system SKILL.md, Graphify Knowledge Graph, Public ID Convention (public_id + nanoid), Two-Runner Testing Strategy (Japa vs Vitest), Three-Plane Architecture (Control / Orchestrator / Execution), UI Validation Visual Feedback Loop (portless + Playwright), API Agent Readiness — Product Brief (+34 more)

### Community 2 - "Worker Package Config"

Cohesion: 0.06
Nodes (35): dependencies, @api-agent-inspector/agents, @api-agent-inspector/execution, @api-agent-inspector/graders, @api-agent-inspector/shared, devDependencies, @eslint/js, tsx (+27 more)

### Community 3 - "Auth & Account Controllers"

Cohesion: 0.08
Nodes (15): ApisController, NewAccountController, SessionController, createApiValidator, createEvaluationValidator, email(), loginValidator, signupValidator (+7 more)

### Community 4 - "API App Package Meta"

Cohesion: 0.07
Nodes (28): @api-agent-inspector/shared, prettier, @types/node, typescript, license, name, prettier, private (+20 more)

### Community 5 - "Dashboard Overview Page"

Cohesion: 0.07
Nodes (18): ApiRow, apis, ApiSummary, chart, chartMeta, EvaluationRow, Issue, issues (+10 more)

### Community 6 - "API Dev Dependencies"

Cohesion: 0.08
Nodes (26): devDependencies, @adonisjs/assembler, @adonisjs/eslint-config, @adonisjs/prettier-config, @adonisjs/tsconfig, csrf, eslint, eslint-plugin-react (+18 more)

### Community 7 - "Agents Package Config"

Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 8 - "Execution Package Config"

Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 9 - "Graders Package Config"

Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 10 - "Shared Package Config"

Cohesion: 0.08
Nodes (25): devDependencies, @eslint/js, @types/node, typescript, typescript-eslint, vitest, engines, node (+17 more)

### Community 11 - "API Runtime Dependencies"

Cohesion: 0.08
Nodes (25): dependencies, @adonisjs/auth, @adonisjs/core, @adonisjs/cors, @adonisjs/inertia, @adonisjs/lucid, @adonisjs/session, @adonisjs/shield (+17 more)

### Community 13 - "New Evaluation Page & Assets"

Cohesion: 0.11
Nodes (17): apps_api_inertia_assets_claude_log, apps_api_inertia_assets_codex_logo, apps_api_inertia_assets_opencode_logo_light, apps_api_inertia_assets_writing, IconName, AgentOption, agents, ApiSummary (+9 more)

### Community 14 - "Root Package & Scripts"

Cohesion: 0.10
Nodes (19): devDependencies, portless, prettier, turbo, typescript, prettier, typescript, name (+11 more)

### Community 15 - "Base TypeScript Config"

Cohesion: 0.10
Nodes (19): compilerOptions, composite, declaration, declarationMap, esModuleInterop, forceConsistentCasingInFileNames, incremental, isolatedModules (+11 more)

### Community 16 - "Adonis Import Aliases"

Cohesion: 0.11
Nodes (19): imports, #abilities/_, #config/_, #controllers/_, #database/_, #events/_, #exceptions/_, #generated/* (+11 more)

### Community 17 - "Inertia App Bootstrap"

Cohesion: 0.21
Nodes (11): apps_api_adonisjs_client_registry_index, apps_api_adonisjs_client_registry_index_registry, client, urlFor, apps_api_inertia_css_app, Layout(), ref_generated_data, @inertiajs/react (+3 more)

### Community 18 - "Shared Evaluation Contracts"

Cohesion: 0.12
Nodes (16): CreateEvaluationRequest, CreateEvaluationResponse, EvaluationAgentId, evaluationAgentIds, EvaluationAreaId, evaluationAreaIds, EvaluationAuthMethod, evaluationAuthMethods (+8 more)

### Community 19 - "Adonis Config Files"

Cohesion: 0.16
Nodes (10): appUrl, http, bodyParserConfig, dbConfig, @adonisjs/core/types, encryptionConfig, EncryptorsList, sessionConfig (+2 more)

### Community 20 - "Bin Entry Points"

Cohesion: 0.15
Nodes (5): APP_ROOT, APP_ROOT, APP_ROOT, @poppinss/ts-exec, reflect-metadata

### Community 21 - "Turborepo Tasks"

Cohesion: 0.13
Nodes (14): dependsOn, outputs, cache, persistent, $schema, tasks, build, dev (+6 more)

### Community 23 - "Inertia Middleware & Transformers"

Cohesion: 0.22
Nodes (5): @adonisjs/inertia/types, InertiaMiddleware, MiddlewareSharedProps, SharedProps, UserTransformer

### Community 24 - "API Test Bootstrap"

Cohesion: 0.20
Nodes (7): plugins, runnerHooks, @japa/api-client, @japa/assert, @japa/browser-client, @japa/plugin-adonisjs, ref_node_net

### Community 25 - "Inertia TSConfig"

Cohesion: 0.22
Nodes (8): compilerOptions, jsx, module, paths, extends, include, @generated/*, @adonisjs/tsconfig/tsconfig.client.json

### Community 26 - "API NPM Scripts"

Cohesion: 0.22
Nodes (9): scripts, build, dev, dev:portless, format, lint, start, test (+1 more)

### Community 27 - "Auth Middleware"

Cohesion: 0.29
Nodes (4): AuthMiddleware, GuestMiddleware, middleware, @adonisjs/auth

### Community 28 - "API TSConfig"

Cohesion: 0.25
Nodes (7): compilerOptions, jsx, outDir, rootDir, extends, references, @adonisjs/tsconfig/tsconfig.app.json

### Community 29 - "Worker TSConfig"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, ../../tsconfig.base.json

### Community 30 - "Agents TSConfig"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, ../../tsconfig.base.json

### Community 31 - "Execution TSConfig"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, ../../tsconfig.base.json

### Community 32 - "Graders TSConfig"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, ../../tsconfig.base.json

### Community 33 - "Shared TSConfig"

Cohesion: 0.25
Nodes (7): compilerOptions, outDir, tsBuildInfoFile, exclude, extends, include, ../../tsconfig.base.json

### Community 34 - "Auth Config"

Cohesion: 0.29
Nodes (5): @adonisjs/auth/types, @adonisjs/core/types, authConfig, Authenticators, EventsList

### Community 36 - "Dashboard Layout & Nav"

Cohesion: 0.33
Nodes (6): apps_api_inertia_css_dashboard, activeNavItem(), DashboardLayout(), Icon(), iconPaths, navItems

### Community 37 - "API Serializer Provider"

Cohesion: 0.29
Nodes (5): @adonisjs/core/http, ApiSerializer, HttpContext, serialize, serializer

### Community 39 - "Vite Config"

Cohesion: 0.33
Nodes (4): viteBackendConfig, @adonisjs/vite, vite, @vitejs/plugin-react

### Community 42 - "Graphify Opencode Plugin"

Cohesion: 0.40
Nodes (3): IMPORTANT: keep the reminder string free of backticks and $(...) constructs., ref_fs, ref_path

### Community 43 - "Design System Principles"

Cohesion: 0.50
Nodes (4): Border-First Elevation Philosophy, Dub Design Tokens (colors, typography, spacing, radius, shadows, surfaces), Pill Architecture (9999px radius system), Tokens-Only Styling Rule

### Community 45 - "Hash Config"

Cohesion: 0.50
Nodes (3): @adonisjs/core/types, hashConfig, HashersList

### Community 46 - "Logger Config"

Cohesion: 0.50
Nodes (3): @adonisjs/core/types, loggerConfig, LoggersList

### Community 47 - "OpenCode Dark Logo"

Cohesion: 0.83
Nodes (3): Dark Theme Logo Variant, OpenCode Brand Logo, Square Glyph Mark (dark #4B4646 square on light #F1ECEC background)

### Community 48 - "OpenCode Light Logo"

Cohesion: 0.67
Nodes (3): Inertia Dashboard Branding, Light Theme Logo Variant, OpenCode Brand Logo

### Community 49 - "Inertia Type Definitions"

Cohesion: 0.50
Nodes (3): InertiaConfig, @inertiajs/core, InertiaProps

### Community 58 - "Codex Logo"

Cohesion: 1.00
Nodes (3): OpenAI Codex (Agent Harness Brand), Codex Logo (SVG), Dashboard Agent Harness UI Usage

### Community 59 - "Writing Icon"

Cohesion: 0.67
Nodes (3): Writing Icon (SVG), Inertia React UI Assets, Pencil-on-Document Writing Icon Concept

## Ambiguous Edges - Review These

- `Recommendations Engine` → `Configuration Snapshot (frozen versions per evaluation)` [AMBIGUOUS]
  docs/evaluation-api-architecture-review.html · relation: conceptually_related_to
- `opencode-logo-dark.svg` → `OpenCode Brand Logo` [AMBIGUOUS]
  apps/api/inertia/assets/opencode-logo-dark.svg · relation: rationale_for

## Knowledge Gaps

- **407 isolated node(s):** `$schema`, `plugin`, `EvaluationStatusDisplay`, `evaluationStatusLabels`, `@adonisjs/inertia/types` (+402 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 543 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **27 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions

_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Recommendations Engine` and `Configuration Snapshot (frozen versions per evaluation)`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `opencode-logo-dark.svg` and `OpenCode Brand Logo`?**
  _Edge tagged AMBIGUOUS (relation: rationale_for) - confidence is low._
- **Why does `@adonisjs/core` connect `Adonis Config Files` to `Evaluations Controller`, `Auth & Account Controllers`, `API App Package Meta`, `Dashboard Overview Page`, `Adonis Providers Registry`, `Bin Entry Points`, `Kernel Middleware Stack`, `Inertia Middleware & Transformers`, `API Test Bootstrap`, `Auth Middleware`, `API Serializer Provider`, `Exception Handler`, `Hash Config`, `Logger Config`, `Inertia Type Definitions`, `Routes & Controllers Registry`, `Container Bindings Middleware`, `Silent Auth Middleware`, `CORS Config`?**
  _High betweenness centrality (0.130) - this node is a cross-community bridge._
- **Why does `@adonisjs/lucid` connect `Evaluations Controller` to `API App Package Meta`, `API Serializer Provider`, `Users & Evaluations Migrations`, `Adonis Config Files`, `APIs Migration`, `Status History Migration`, `API Test Bootstrap`?**
  _High betweenness centrality (0.041) - this node is a cross-community bridge._
- **Why does `@adonisjs/inertia` connect `Auth Pages` to `Dashboard Layout & Nav`, `Dashboard Overview Page`, `API App Package Meta`, `Adonis Providers Registry`, `New Evaluation Page & Assets`, `Inertia App Bootstrap`, `Inertia Middleware & Transformers`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **What connects `$schema`, `plugin`, `EvaluationStatusDisplay` to the rest of the system?**
  _407 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Evaluations Controller` be split into smaller, more focused modules?**
  _Cohesion score 0.06138841078600115 - nodes in this community are weakly interconnected._
