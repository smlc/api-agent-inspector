import type { EvaluationTaskDefinition } from "../task/evaluation_task_definition.js";

export const validPin = {
  displayValue: " Go 1.24 ",
  immutableRef: " docker.io/library/golang@sha256:abc123 ",
  digest: `sha256:${"a".repeat(64)}`,
  source: " runtime registry ",
  owner: " platform ",
};

export const validTargetConfiguration = {
  api: { ...validPin, displayValue: "2026-08-01" },
  documentation: { ...validPin, displayValue: "docs-2026-08-01" },
  sdk: {
    packageName: "acme-sdk",
    version: { ...validPin, displayValue: "4.2.0" },
  },
  task: {
    key: "core.create-resource",
    definition: { ...validPin, displayValue: "core-create-resource-v1" },
  },
  grader: {
    id: "builtin.api-readiness",
    version: { ...validPin, displayValue: "1.0.0" },
  },
  execution: {
    runtime: { ...validPin, displayValue: "go1.24" },
    timeoutMs: 300000,
    resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
    networkPolicy: {
      allowInternet: false,
      allowedHosts: ["api.example.com", "docs.example.com"],
    },
  },
};

export const validObservedEvidence = {
  repository: { snapshotDigest: "sha256:repository" },
  runtime: { name: "go", version: "1.24.0" },
  dependencies: [{ name: "acme-sdk", version: "4.2.0" }],
  commands: [{ command: "go test ./...", exitCode: 0, durationMs: 1200 }],
  sdkUsage: [{ packageName: "acme-sdk", version: "4.2.0" }],
  apiInteractions: [
    {
      method: "post",
      path: "/v1/resources",
      statusCode: 201,
      host: "api.example.com",
      requestBody: '{"name":"widget"}',
      responseBody: '{"id":"res_01"}',
      durationMs: 42,
    },
  ],
  artifacts: [
    {
      storage: "r2" as const,
      key: "tenant/evaluation/run/result.txt",
      contentType: "text/plain",
      size: 42,
      sha256: "ab".repeat(32),
      redaction: "none" as const,
    },
  ],
};

export const validTaskDefinition: EvaluationTaskDefinition = {
  target: {
    key: "core.create-resource",
    definition: { ...validPin, displayValue: "core-create-resource-v1" },
  },
  instructionsTemplate: "Build the requested resource service for this scenario: {{scenario}}",
  setupCommands: ["go mod init example.com/app"],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    {
      id: "resource-created",
      kind: "api_interaction",
      description: "The API creates the requested resource.",
      method: "POST",
      path: "/v1/resources",
      expectedStatusCode: 201,
      requestBodyContains: '"name"',
      responseBodyContains: '"id"',
    },
  ],
  fixturePaths: ["fixtures/api.json"],
  graderIds: ["builtin.api-readiness"],
};

export const validProviderModel = {
  id: "gpt-5",
  displayName: "GPT-5",
  family: "gpt-5",
  tier: "flagship" as const,
  status: "current" as const,
  createdAt: "2025-08-07T00:00:00.000Z",
  ownedBy: "openai",
  contextWindow: 400000,
  shutdownDate: null,
  compatibleHarnesses: ["codex" as const, "opencode" as const],
  supportsReasoningEffort: true,
  reasoningEfforts: ["low", "medium", "high"],
  badges: ["flagship" as const, "latest" as const, "reasoning" as const],
  isLatestInFamily: true,
  isFlagship: true,
  rank: 0,
  source: "curated" as const,
};

export const validProviderModelCatalog = {
  provider: "openai" as const,
  providerName: "OpenAI",
  fetchedAt: "2026-11-08T10:00:00.000Z",
  source: "curated" as const,
  stale: false,
  totalAvailable: 1,
  models: [validProviderModel],
  flagshipModelId: "gpt-5",
};

export const validCredentialProvisioning = {
  authMethod: "bearer_token" as const,
  source: "credential_broker" as const,
  credentialRef: "credref_eval_01_run_01",
  scope: {
    tenantId: "tenant-01",
    evaluationId: "eval_01",
    runId: "run_01",
  },
  lifetime: {
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:15:00.000Z",
  },
  revocation: {
    revocable: true,
    revocationRef: "revoke_01",
  },
  audit: { auditId: "audit_01" },
  injection: {
    kind: "outbound_header" as const,
    host: "api.example.test",
    header: "authorization",
    prefix: "Bearer ",
  },
};
