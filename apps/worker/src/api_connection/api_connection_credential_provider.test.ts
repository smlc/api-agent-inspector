import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import { describe, expect, it, vi } from "vitest";
import { ApiConnectionCredentialProvider } from "./api_connection_credential_provider.js";
import { CredentialProvisioningError } from "../credential_provider.js";
import type { EvaluationCredentialProvider } from "../credential_provider.js";

const resolved = {
  sandboxUrl: "https://api.example.test",
  headers: [
    { name: "Authorization", value: "Bearer synthetic-token" },
    { name: "X-Workspace-Id", value: "synthetic-workspace" },
  ],
};

function planFor(source: CredentialInjectionPlan["source"], header: string): CredentialInjectionPlan {
  return {
    authMethod: "api_key",
    source,
    credentialRef: "apiconn:api_123456789012345:v1",
    scope: { tenantId: "tenant-01", evaluationId: "eval_01", runId: "run_01" },
    revocable: false,
    injection: { kind: "outbound_header", host: "api.example.test", header },
  };
}

function fallbackProvider(): EvaluationCredentialProvider & {
  provision: ReturnType<typeof vi.fn>;
  revoke: ReturnType<typeof vi.fn>;
} {
  return {
    provision: vi.fn(async () => undefined),
    revoke: vi.fn(async () => undefined),
  };
}

describe("ApiConnectionCredentialProvider", () => {
  it("injects the header that matches the plan, ignoring case", async () => {
    const injected: string[] = [];
    const provider = new ApiConnectionCredentialProvider(resolved, fallbackProvider());

    await provider.provision(planFor("api_connection", "x-workspace-id"), {
      injectSecret: async (value) => {
        injected.push(value);
      },
    });

    expect(injected).toEqual(["synthetic-workspace"]);
  });

  it("fails when the pinned connection has no header for the plan", async () => {
    const provider = new ApiConnectionCredentialProvider(resolved, fallbackProvider());

    await expect(
      provider.provision(planFor("api_connection", "x-missing"), {
        injectSecret: async () => undefined,
      }),
    ).rejects.toEqual(new CredentialProvisioningError("credential_provider_failed"));
  });

  it("delegates other sources to the fallback provider", async () => {
    const fallback = fallbackProvider();
    const provider = new ApiConnectionCredentialProvider(resolved, fallback);
    const plan = planFor("agent_profile", "authorization");
    const destination = { injectSecret: async () => undefined };

    await provider.provision(plan, destination);
    await provider.revoke(plan);

    expect(fallback.provision).toHaveBeenCalledWith(plan, destination);
    expect(fallback.revoke).toHaveBeenCalledWith(plan);
  });

  it("has nothing to revoke upstream for connection headers", async () => {
    const fallback = fallbackProvider();
    const provider = new ApiConnectionCredentialProvider(resolved, fallback);

    await provider.revoke(planFor("api_connection", "authorization"));

    expect(fallback.revoke).not.toHaveBeenCalled();
  });
});
