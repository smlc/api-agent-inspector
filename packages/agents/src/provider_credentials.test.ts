import type { EvaluationCredentialProvisioning } from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import {
  providerCredentialSpecs,
  reconcileProviderCredentials,
} from "./provider_credentials.js";

const scope = {
  tenantId: "00000000-0000-4000-8000-000000000001",
  evaluationId: "eval_123456789012345",
  runId: "run_123456789012345",
};

function profile(
  injection: Partial<EvaluationCredentialProvisioning["injection"]> = {},
): EvaluationCredentialProvisioning {
  return {
    authMethod: "bearer_token",
    source: "agent_profile",
    credentialRef: "credref-profile",
    scope,
    lifetime: { issuedAt: "2026-01-01T00:00:00.000Z" },
    revocation: { revocable: false },
    audit: { auditId: "agent-profile-run" },
    injection: {
      kind: "outbound_header",
      host: "api.openai.com",
      header: "authorization",
      prefix: "Bearer ",
      ...injection,
    },
  };
}

describe("provider credential specs", () => {
  it("declares the Codex egress target and CLI variable", () => {
    expect(providerCredentialSpecs.codex).toEqual({
      host: "api.openai.com",
      header: "authorization",
      prefix: "Bearer ",
      environmentVariable: "CODEX_API_KEY",
      placeholder: "sk-codex-egress-placeholder",
    });
  });

  it("declares the Claude Code egress target and CLI variable", () => {
    expect(providerCredentialSpecs["claude-code"]).toEqual({
      host: "api.anthropic.com",
      header: "x-api-key",
      environmentVariable: "ANTHROPIC_API_KEY",
      placeholder: "sk-ant-egress-placeholder",
    });
  });
});

describe("reconcileProviderCredentials", () => {
  it("accepts a matching agent profile plan", () => {
    expect(reconcileProviderCredentials("codex", [profile()])).toEqual({
      ok: true,
    });
  });

  it("matches the header and host case-insensitively", () => {
    expect(
      reconcileProviderCredentials("codex", [
        profile({ host: "API.OpenAI.com", header: "Authorization" }),
      ]),
    ).toEqual({ ok: true });
  });

  it("reports a missing agent profile when none is provisioned", () => {
    expect(reconcileProviderCredentials("codex", [])).toEqual({
      ok: false,
      reason: "agent_profile_missing",
    });
  });

  it("ignores non-profile credentials when looking for the profile", () => {
    expect(
      reconcileProviderCredentials("codex", [
        { ...profile(), source: "api_connection" },
      ]),
    ).toEqual({ ok: false, reason: "agent_profile_missing" });
  });

  it.each([
    ["host", { host: "api.anthropic.com" }],
    ["header", { header: "x-api-key" }],
    ["prefix", { prefix: "" }],
  ])("reports a mismatched %s", (_field, injection) => {
    expect(
      reconcileProviderCredentials("codex", [profile(injection)]),
    ).toEqual({ ok: false, reason: "agent_profile_mismatch" });
  });

  it("accepts a plan that matches any profile among several", () => {
    expect(
      reconcileProviderCredentials("codex", [
        profile({ host: "api.anthropic.com" }),
        profile(),
      ]),
    ).toEqual({ ok: true });
  });

  it("does not check agents without a provider credential spec", () => {
    expect(reconcileProviderCredentials("opencode", [])).toEqual({ ok: true });
  });
});
