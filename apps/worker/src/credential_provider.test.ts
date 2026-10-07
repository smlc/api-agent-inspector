import type {
  CredentialInjectionPlan,
  PreparedAgentRun,
} from "@api-agent-inspector/agents";
import type {
  EnvironmentHandle,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import {
  CredentialProvisioningError,
  provisionAgentRunCredentials,
} from "./credential_provider.js";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "./credential_provider.js";
import { describe, expect, it, vi } from "vitest";

const environment: EnvironmentHandle = { id: "sandbox-1" };
const scope = { tenantId: "tenant-1", evaluationId: "eval-1", runId: "run-1" };
const plan: CredentialInjectionPlan = {
  authMethod: "bearer_token",
  source: "credential_broker",
  credentialRef: "opaque-credential-reference",
  scope,
  expiresAt: "2026-01-01T00:15:00.000Z",
  revocable: true,
  revocationRef: "opaque-revocation-reference",
  injection: { kind: "environment", name: "API_ACCESS_TOKEN" },
};
const preparedRun: PreparedAgentRun = {
  input: {
    agentId: "codex",
    taskKey: "core.create-resource",
    instructions: "Create a resource",
    environment,
    execution: {
      create: async () => environment,
      writeFile: async () => {},
      readFile: async () => new Uint8Array(),
      exec: async () => ({
        exitCode: 0,
        stdout: "",
        stderr: "",
        durationMs: 0,
      }),
      collectArtifacts: async () => [],
      destroy: async () => {},
    },
    timeoutMs: 120000,
    environmentVariables: {},
  },
  credentialInjectionPlans: [plan],
};

class FakeSecureCredentialInjector implements SecureCredentialInjector {
  readonly values = new Map<string, string>();

  async injectSecret(
    handle: EnvironmentHandle,
    target: CredentialInjectionPlan["injection"],
    secretValue: string,
  ) {
    this.values.set(
      `${handle.id}:${target.kind}:${target.kind === "environment" ? target.name : target.path}`,
      secretValue,
    );
  }

  async clearSecret(
    handle: EnvironmentHandle,
    target: CredentialInjectionPlan["injection"],
  ) {
    this.values.delete(
      `${handle.id}:${target.kind}:${target.kind === "environment" ? target.name : target.path}`,
    );
  }
}

function fakeProvider(options: { failAfterInject?: boolean } = {}) {
  const revoke = vi.fn(async () => {});
  const provider: EvaluationCredentialProvider = {
    async provision(
      _plan: CredentialInjectionPlan,
      destination: CredentialSecretDestination,
    ) {
      await destination.injectSecret("provider-secret-value");
      if (options.failAfterInject) throw new Error("upstream provider error");
    },
    revoke,
  };
  return { provider, revoke };
}

describe("worker credential provider boundary", () => {
  it("injects through the secure destination without returning secret material", async () => {
    const injector = new FakeSecureCredentialInjector();
    const { provider, revoke } = fakeProvider();

    const session = await provisionAgentRunCredentials({
      preparedRun,
      environment,
      expectedScope: scope,
      provider,
      injector,
      now: new Date("2026-01-01T00:01:00.000Z"),
    });

    expect(injector.values.get("sandbox-1:environment:API_ACCESS_TOKEN")).toBe(
      "provider-secret-value",
    );
    expect(JSON.stringify(session)).not.toContain("provider-secret-value");
    expect(JSON.stringify(preparedRun.input)).not.toContain(
      "provider-secret-value",
    );

    await session.cleanup();

    expect(injector.values.size).toBe(0);
    expect(revoke).toHaveBeenCalledWith(plan);
    await session.cleanup();
    expect(revoke).toHaveBeenCalledOnce();
  });

  it("rejects a mismatched run scope or expired credential before provider access", async () => {
    const injector = new FakeSecureCredentialInjector();
    const { provider } = fakeProvider();

    await expect(
      provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope: { ...scope, runId: "other-run" },
        provider,
        injector,
        now: new Date("2026-01-01T00:01:00.000Z"),
      }),
    ).rejects.toMatchObject<Partial<CredentialProvisioningError>>({
      category: "credential_scope_mismatch",
    });
    await expect(
      provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope: scope,
        provider,
        injector,
        now: new Date("2026-01-01T00:15:00.000Z"),
      }),
    ).rejects.toMatchObject<Partial<CredentialProvisioningError>>({
      category: "credential_expired",
    });

    expect(injector.values.size).toBe(0);
  });

  it("rolls back injected values and revokes when provider provisioning fails", async () => {
    const injector = new FakeSecureCredentialInjector();
    const { provider, revoke } = fakeProvider({ failAfterInject: true });

    await expect(
      provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope: scope,
        provider,
        injector,
        now: new Date("2026-01-01T00:01:00.000Z"),
      }),
    ).rejects.toMatchObject<Partial<CredentialProvisioningError>>({
      category: "credential_provider_failed",
    });

    expect(injector.values.size).toBe(0);
    expect(revoke).toHaveBeenCalledWith(plan);
  });
});
