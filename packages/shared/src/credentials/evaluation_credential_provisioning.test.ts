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
  it("keys each injection target by its kind and identifier", () => {
    expect(
      credentialInjectionTargetKey({ kind: "environment", name: "API_TOKEN" }),
    ).toBe("environment:API_TOKEN");
    expect(
      credentialInjectionTargetKey({
        kind: "file",
        path: "/workspace/.token",
        mode: "0600",
      }),
    ).toBe("file:/workspace/.token");
    expect(
      credentialInjectionTargetKey({
        kind: "outbound_header",
        host: "api.example.test",
        header: "authorization",
      }),
    ).toBe("outbound_header:api.example.test");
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
      injection: { kind: "file", path: "../token", mode: "0644" },
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        { field: "secret", message: "raw credential material is not allowed" },
        {
          field: "lifetime.expiresAt",
          message: "must be later than issuedAt",
        },
        {
          field: "injection.path",
          message: "must be an absolute path without parent traversal",
        },
        { field: "injection.mode", message: "must be 0600" },
      ]),
    );
  });

  it("normalizes credential lifetime and file injection deterministically", () => {
    const provisioning = {
      ...validCredentialProvisioning,
      credentialRef: " credref_01 ",
      injection: { kind: "file" as const, path: " /workspace/.credentials/api " , mode: "0600" as const },
    };
    const normalized = normalizeEvaluationCredentialProvisioning(provisioning);

    expect(normalized.credentialRef).toBe("credref_01");
    expect(normalized.lifetime.issuedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(normalized.injection).toEqual({
      kind: "file",
      path: "/workspace/.credentials/api",
      mode: "0600",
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
