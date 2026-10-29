import { describe, expect, it, vi } from "vitest";
import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import {
  createSecretKeyring,
  encryptSecret,
} from "@api-agent-inspector/credential-crypto";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "../../credential_provider.js";
import { AgentProfileCredentialProvider } from "./agent_profile_credential_provider.js";
import type { PostgresAgentProfileCredentialReader } from "../neon/postgres_agent_profile_credential_reader.js";

const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
const encryption = { key, keyId: "v1" };
const credentialRef = "agentcred_123456789012345";

function plan(
  source: CredentialInjectionPlan["source"] = "agent_profile",
): CredentialInjectionPlan {
  return {
    authMethod: "bearer_token",
    source,
    credentialRef,
    scope: { tenantId: "tenant-1", evaluationId: "eval_1", runId: "run_1" },
    expiresAt: "2030-01-01T00:00:00.000Z",
    revocable: false,
    injection: {
      kind: "outbound_header",
      host: "api.openai.com",
      header: "authorization",
      prefix: "Bearer ",
    },
  };
}

function fallbackProvider(): EvaluationCredentialProvider & {
  provision: ReturnType<typeof vi.fn>;
  revoke: ReturnType<typeof vi.fn>;
} {
  return {
    provision: vi.fn(async () => {}),
    revoke: vi.fn(async () => {}),
  };
}

async function sealedFor(tenantId: string, secret: string) {
  return JSON.stringify(
    await encryptSecret(secret, createSecretKeyring(key), {
      tenantId,
      credentialRef,
    }),
  );
}

describe("AgentProfileCredentialProvider", () => {
  it("decrypts a tenant-scoped profile key and injects it through the secure destination", async () => {
    const secret = "sk-profile-secret-1234";
    const read = vi.fn(async () => sealedFor("tenant-1", secret));
    const reader = { read } as unknown as PostgresAgentProfileCredentialReader;
    const fallback = fallbackProvider();
    const provider = new AgentProfileCredentialProvider(fallback, reader, encryption);
    const injectSecret = vi.fn(async () => {});
    const destination: CredentialSecretDestination = { injectSecret };

    await provider.provision(plan(), destination);

    expect(read).toHaveBeenCalledWith("tenant-1", credentialRef);
    expect(injectSecret).toHaveBeenCalledWith(secret);
    expect(fallback.provision).not.toHaveBeenCalled();
  });

  it("fails closed when a ciphertext from another tenant is returned for this plan", async () => {
    const reader = {
      read: vi.fn(async () => sealedFor("tenant-2", "sk-other-tenant-key")),
    } as unknown as PostgresAgentProfileCredentialReader;
    const injectSecret = vi.fn(async () => {});
    const provider = new AgentProfileCredentialProvider(
      fallbackProvider(),
      reader,
      encryption,
    );

    await expect(
      provider.provision(plan(), { injectSecret }),
    ).rejects.toMatchObject({ category: "credential_provider_failed" });
    expect(injectSecret).not.toHaveBeenCalled();
  });

  it("fails closed when the referenced profile key is missing", async () => {
    const reader = {
      read: vi.fn(async () => null),
    } as unknown as PostgresAgentProfileCredentialReader;
    const provider = new AgentProfileCredentialProvider(
      fallbackProvider(),
      reader,
      encryption,
    );

    await expect(
      provider.provision(plan(), { injectSecret: async () => {} }),
    ).rejects.toMatchObject({
      category: "credential_provider_failed",
    });
  });

  it("delegates evaluation-scoped mock credentials to the existing provider", async () => {
    const fallback = fallbackProvider();
    const reader = {
      read: vi.fn(),
    } as unknown as PostgresAgentProfileCredentialReader;
    const provider = new AgentProfileCredentialProvider(fallback, reader, encryption);
    const mockPlan = plan("mock");
    const destination: CredentialSecretDestination = {
      injectSecret: async () => {},
    };

    await provider.provision(mockPlan, destination);
    await provider.revoke(mockPlan);

    expect(fallback.provision).toHaveBeenCalledWith(mockPlan, destination);
    expect(fallback.revoke).toHaveBeenCalledWith(mockPlan);
    expect(reader.read).not.toHaveBeenCalled();
  });
});
