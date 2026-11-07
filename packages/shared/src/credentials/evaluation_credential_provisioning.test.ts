import {
  credentialInjectionTargetKey,
  isEvaluationCredentialProvisioning,
  normalizeEvaluationCredentialProvisioning,
  serializeEvaluationCredentialProvisioning,
  validateEvaluationCredentialProvisioning,
} from "./evaluation_credential_provisioning.js";
import {
  validCredentialProvisioning,
} from "../fixtures/valid_contracts.js";
import { describe, expect, it } from "vitest";

describe("evaluation credential provisioning", () => {
  it("keys each injection target by its kind, host, and header", () => {
    expect(
      credentialInjectionTargetKey({
        kind: "outbound_header",
        host: "api.example.test",
        header: "Authorization",
      }),
    ).toBe("outbound_header:api.example.test:authorization");
    expect(
      credentialInjectionTargetKey({
        kind: "outbound_header",
        host: "api.example.test",
        header: "x-workspace-id",
      }),
    ).not.toBe(
      credentialInjectionTargetKey({
        kind: "outbound_header",
        host: "api.example.test",
        header: "authorization",
      }),
    );
  });

  it("accepts an api_connection plan without a fixed expiry", () => {
    const provisioning = {
      ...validCredentialProvisioning,
      source: "api_connection" as const,
      lifetime: { issuedAt: "2026-01-01T00:00:00.000Z" },
    };

    expect(validateEvaluationCredentialProvisioning(provisioning)).toEqual([]);
    expect(normalizeEvaluationCredentialProvisioning(provisioning).lifetime).toEqual({
      issuedAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("still requires an expiry for other credential sources", () => {
    expect(
      validateEvaluationCredentialProvisioning({
        ...validCredentialProvisioning,
        source: "agent_profile",
        lifetime: { issuedAt: "2026-01-01T00:00:00.000Z" },
      }),
    ).toEqual([{ field: "lifetime.expiresAt", message: "must be a non-empty string" }]);
  });

  it("validates secret-free credential provisioning metadata", () => {
    expect(validateEvaluationCredentialProvisioning(validCredentialProvisioning)).toEqual([]);
    expect(isEvaluationCredentialProvisioning(validCredentialProvisioning)).toBe(true);
  });

  it("rejects raw credentials and invalid scope, lifetime, and injection data", () => {
    const issues = validateEvaluationCredentialProvisioning({
      ...validCredentialProvisioning,
      secret: "raw-secret",
      lifetime: {
        issuedAt: "2026-01-01T00:15:00.000Z",
        expiresAt: "2026-01-01T00:00:00.000Z",
      },
      injection: { kind: "environment", name: "API_TOKEN" },
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        { field: "secret", message: "raw credential material is not allowed" },
        {
          field: "lifetime.expiresAt",
          message: "must be later than issuedAt",
        },
        { field: "injection.kind", message: "must be outbound_header" },
      ]),
    );
  });

  it.each([
    { kind: "environment", name: "API_TOKEN" },
    { kind: "file", path: "/workspace/.token", mode: "0600" },
  ])("rejects non-gateway injection kind %o", (injection) => {
    expect(
      validateEvaluationCredentialProvisioning({
        ...validCredentialProvisioning,
        injection,
      }),
    ).toEqual([{ field: "injection.kind", message: "must be outbound_header" }]);
  });

  it("normalizes credential reference and outbound target deterministically", () => {
    const provisioning = {
      ...validCredentialProvisioning,
      credentialRef: " credref_01 ",
      injection: {
        kind: "outbound_header" as const,
        host: " API.Example.com ",
        header: " Authorization ",
        prefix: "Bearer ",
      },
    };
    const normalized = normalizeEvaluationCredentialProvisioning(provisioning);

    expect(normalized.credentialRef).toBe("credref_01");
    expect(normalized.lifetime.issuedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(normalized.injection).toEqual({
      kind: "outbound_header",
      host: "api.example.com",
      header: "authorization",
      prefix: "Bearer ",
    });
    expect(serializeEvaluationCredentialProvisioning(provisioning)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("accepts outbound header injection and keeps the secret out of metadata", () => {
    const provisioning = {
      ...validCredentialProvisioning,
      injection: {
        kind: "outbound_header" as const,
        host: " API.Example.com ",
        header: "Authorization",
        prefix: "Bearer ",
      },
    };

    expect(validateEvaluationCredentialProvisioning(provisioning)).toEqual([]);
    expect(
      normalizeEvaluationCredentialProvisioning(provisioning).injection,
    ).toEqual({
      kind: "outbound_header",
      host: "api.example.com",
      header: "authorization",
      prefix: "Bearer ",
    });
  });

  it("rejects outbound header targets that cannot be enforced", () => {
    const issues = validateEvaluationCredentialProvisioning({
      ...validCredentialProvisioning,
      injection: {
        kind: "outbound_header",
        host: "https://api.example.com/v1",
        header: "not a header",
        prefix: 42,
      },
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "injection.host",
          message: "must be a hostname without a scheme, path, or wildcard",
        },
        {
          field: "injection.header",
          message: "must be a valid HTTP header name",
        },
        { field: "injection.prefix", message: "must be a string" },
      ]),
    );
  });
});
