import type { EvaluationConfigurationSnapshot } from "@api-agent-inspector/shared";

function pin(displayValue: string) {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: "control-plane",
    owner: "platform",
  };
}

export const validConfigurationSnapshot: EvaluationConfigurationSnapshot = {
  apiId: "api_123456789012345",
  agentIds: ["codex"],
  areaIds: ["core"],
  authentication: { method: "api_key" },
  apiConnection: { credentialRef: "apiconn:api_123456789012345:v1", version: 1 },
  sandbox: { url: "https://api.example.test" },
  webhook: null,
  scenario: null,
  shared: {
    api: pin("2026-08"),
    documentation: pin("2026-08-docs"),
    sdk: { packageName: "sample-sdk", version: pin("1.0.0") },
    execution: {
      runtime: pin("go1.24"),
      timeoutMs: 300000,
      resourceLimits: { cpuCores: 1, memoryMb: 512, diskMb: 1024 },
      networkPolicy: { allowInternet: false, allowedHosts: ["api.example.test"] },
    },
  },
  tasks: [
    {
      key: "core.create-resource",
      definition: pin("core.create-resource-v1"),
      grader: { id: "builtin.api-readiness", version: pin("1.0.0") },
    },
  ],
  credentialProvisioning: [
    {
      authMethod: "api_key",
      source: "mock",
      credentialRef: "credref_run_123456789012345",
      scope: {
        tenantId: "00000000-0000-4000-8000-000000000001",
        evaluationId: "eval_123456789012345",
        runId: "run_123456789012345",
      },
      lifetime: {
        issuedAt: "2026-01-01T00:00:00.000Z",
        expiresAt: "2026-01-01T00:15:00.000Z",
      },
      revocation: { revocable: true, revocationRef: "revoke_run_123456789012345" },
      audit: { auditId: "audit_run_123456789012345" },
      injection: {
        kind: "outbound_header",
        host: "api.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
    },
  ],
};
