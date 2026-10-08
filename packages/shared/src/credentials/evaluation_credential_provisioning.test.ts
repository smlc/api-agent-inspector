import {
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

});
