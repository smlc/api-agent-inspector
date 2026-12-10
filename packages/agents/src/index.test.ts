import type {
  EvaluationCredentialProvisioning,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import type {
  EnvironmentManifest,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import {
  AgentRunMappingError,
  mapEnvironmentManifestToAgentRun,
} from "./index.js";
import { describe, expect, it } from "vitest";

const digest = `sha256:${"a".repeat(64)}`;

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `${displayValue}:immutable`,
    digest,
    source: "fixture registry",
    owner: "fixture owner",
  };
}

function manifest(agentId: "codex" | "claude-code"): EnvironmentManifest {
  return {
    target: {
      api: pin("api"),
      documentation: pin("docs"),
      sdk: { packageName: "acme-sdk", version: pin("sdk") },
      task: { key: "core.create-resource", definition: pin("task") },
      grader: { id: "builtin.api-readiness", version: pin("grader") },
      execution: {
        runtime: pin("go1.24"),
        timeoutMs: 120000,
        resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
        networkPolicy: {
          allowInternet: false,
          allowedHosts: ["api.example.com"],
        },
      },
    },
    agentId,
    repository: { kind: "empty", workingDirectory: "/workspace" },
    task: {
      scenario: "Build a resource API",
      instructionsPath: "/workspace/TASK.md",
      setupCommands: ["go mod init example.com/app"],
      testCommands: ["go test ./..."],
    },
    nonSecretEnvironmentVariableNames: ["API_BASE_URL", "LOG_LEVEL"],
    cleanup: {
      destroyOn: ["success", "failure", "timeout", "cancellation", "retry"],
      artifactPaths: ["/workspace/evidence"],
    },
  };
}

const execution = {
  assertResourceLimitsSupported: () => {},
  create: async () => ({ id: "environment-1" }),
  writeFile: async () => {},
  readFile: async () => new Uint8Array(),
  exec: async () => ({ exitCode: 0, stdout: "", stderr: "", durationMs: 0 }),
  collectArtifacts: async () => [],
  readEgressRecords: async () => ({
    records: [],
    droppedTargetApi: 0,
    droppedExternal: 0,
  }),
  destroy: async () => {},
} satisfies ExecutionEnvironment;

const credential: EvaluationCredentialProvisioning = {
  authMethod: "bearer_token",
  source: "credential_broker",
  credentialRef: "opaque-credential-ref",
  scope: {
    tenantId: "tenant-1",
    evaluationId: "eval-1",
    runId: "run-1",
  },
  lifetime: {
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:15:00.000Z",
  },
  revocation: { revocable: true, revocationRef: "revoke-1" },
  audit: { auditId: "audit-1" },
  injection: {
    kind: "outbound_header",
    host: "api.example.com",
    header: "authorization",
    prefix: "Bearer ",
  },
};

const credentialScope = {
  tenantId: "tenant-1",
  evaluationId: "eval-1",
  runId: "run-1",
};

describe("agents", () => {
  it("loads", () => {
    expect(true).toBe(true);
  });

  it("maps a manifest into harness input and a separate credential plan", () => {
    const prepared = mapEnvironmentManifestToAgentRun({
      manifest: manifest("codex"),
      environment: { id: "environment-1" },
      execution,
      environmentVariables: {
        API_BASE_URL: "https://api.example.com",
        LOG_LEVEL: "debug",
      },
      credentialProvisionings: [credential],
      credentialScope,
      now: new Date("2026-01-01T00:01:00.000Z"),
    });

    expect(prepared.input).toMatchObject({
      agentId: "codex",
      taskKey: "core.create-resource",
      instructions: "Build a resource API",
      workingDirectory: "/workspace",
      instructionsPath: "/workspace/TASK.md",
      environment: { id: "environment-1" },
      timeoutMs: 120000,
      environmentVariables: {
        API_BASE_URL: "https://api.example.com",
        LOG_LEVEL: "debug",
      },
    });
    expect(JSON.stringify(prepared.input)).not.toContain(
      "opaque-credential-ref",
    );
    expect(prepared.credentialInjectionPlans).toEqual([
      {
        authMethod: "bearer_token",
        source: "credential_broker",
        credentialRef: "opaque-credential-ref",
        scope: credentialScope,
        expiresAt: "2026-01-01T00:15:00.000Z",
        revocable: true,
        revocationRef: "revoke-1",
        injection: {
          kind: "outbound_header",
          host: "api.example.com",
          header: "authorization",
          prefix: "Bearer ",
        },
      },
    ]);
  });

  it("resolves the working directory and instructions path like the materializer", () => {
    const base = manifest("codex");
    const prepared = mapEnvironmentManifestToAgentRun({
      manifest: {
        ...base,
        repository: { kind: "empty", workingDirectory: "/workspace/./app/" },
        task: { ...base.task, instructionsPath: "/workspace/app/./TASK.md" },
      },
      environment: { id: "environment-1" },
      execution,
    });

    expect(prepared.input).toMatchObject({
      workingDirectory: "/workspace/app",
      instructionsPath: "/workspace/app/TASK.md",
    });
  });

  it("rejects an instructions path that escapes the workspace", () => {
    const base = manifest("codex");

    let error: unknown;
    try {
      mapEnvironmentManifestToAgentRun({
        manifest: {
          ...base,
          task: { ...base.task, instructionsPath: "/etc/TASK.md" },
        },
        environment: { id: "environment-1" },
        execution,
      });
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(AgentRunMappingError);
    expect(error).toMatchObject({ category: "invalid_manifest" });
    expect((error as Error).message).toContain("path is outside the workspace");
  });

  it("maps every credential provisioning into its own injection plan", () => {
    const second = {
      ...credential,
      credentialRef: "opaque-credential-ref-2",
      revocation: { revocable: true, revocationRef: "revoke-2" },
      injection: {
        kind: "outbound_header" as const,
        host: "api.openai.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
    };
    const prepared = mapEnvironmentManifestToAgentRun({
      manifest: manifest("codex"),
      environment: { id: "environment-1" },
      execution,
      credentialProvisionings: [credential, second],
      credentialScope,
      now: new Date("2026-01-01T00:01:00.000Z"),
    });

    expect(
      prepared.credentialInjectionPlans.map((plan) => plan.credentialRef),
    ).toEqual(["opaque-credential-ref", "opaque-credential-ref-2"]);
    expect(
      prepared.credentialInjectionPlans.map((plan) => plan.injection.host),
    ).toEqual(["api.example.com", "api.openai.example.test"]);
  });

  it("gives Codex and Claude Code equivalent inputs and limits", () => {
    const makeInput = (agentId: "codex" | "claude-code") =>
      mapEnvironmentManifestToAgentRun({
        manifest: manifest(agentId),
        environment: { id: "environment-1" },
        execution,
        environmentVariables: { LOG_LEVEL: "debug" },
      }).input;
    const codexInput = makeInput("codex");
    const claudeInput = makeInput("claude-code");

    expect({ ...codexInput, agentId: undefined }).toEqual({
      ...claudeInput,
      agentId: undefined,
    });
  });

  it("rejects undeclared and secret-named environment variables", () => {
    const invalidEnvironmentVariables: ReadonlyArray<
      Readonly<Record<string, string>>
    > = [
      { EXTRA_FLAG: "true" },
      { ACME_API_TOKEN: "should-not-be-a-plain-variable" },
    ];

    for (const environmentVariables of invalidEnvironmentVariables) {
      expect(() =>
        mapEnvironmentManifestToAgentRun({
          manifest: manifest("codex"),
          environment: { id: "environment-1" },
          execution,
          environmentVariables,
        }),
      ).toThrowError(AgentRunMappingError);
      try {
        mapEnvironmentManifestToAgentRun({
          manifest: manifest("codex"),
          environment: { id: "environment-1" },
          execution,
          environmentVariables,
        });
      } catch (error) {
        expect((error as AgentRunMappingError).category).toBe(
          "invalid_environment_variables",
        );
      }
    }
  });

  it("classifies invalid manifest, mismatched scope, and expired credentials", () => {
    expect(() =>
      mapEnvironmentManifestToAgentRun({
        manifest: {},
        environment: { id: "environment-1" },
        execution,
      }),
    ).toThrowError(expect.objectContaining({ category: "invalid_manifest" }));

    expect(() =>
      mapEnvironmentManifestToAgentRun({
        manifest: manifest("codex"),
        environment: { id: "environment-1" },
        execution,
        credentialProvisionings: [credential],
        credentialScope: { ...credentialScope, runId: "another-run" },
        now: new Date("2026-01-01T00:01:00.000Z"),
      }),
    ).toThrowError(
      expect.objectContaining({ category: "credential_scope_mismatch" }),
    );

    expect(() =>
      mapEnvironmentManifestToAgentRun({
        manifest: manifest("codex"),
        environment: { id: "environment-1" },
        execution,
        credentialProvisionings: [credential],
        credentialScope,
        now: new Date("2026-01-01T00:15:00.000Z"),
      }),
    ).toThrowError(expect.objectContaining({ category: "credential_expired" }));
  });

  it("classifies raw credential material as invalid provisioning metadata", () => {
    expect(() =>
      mapEnvironmentManifestToAgentRun({
        manifest: manifest("codex"),
        environment: { id: "environment-1" },
        execution,
        credentialProvisionings: [{ ...credential, token: "raw-token-value" }],
        credentialScope,
        now: new Date("2026-01-01T00:01:00.000Z"),
      }),
    ).toThrowError(expect.objectContaining({ category: "invalid_credential" }));
  });
});
