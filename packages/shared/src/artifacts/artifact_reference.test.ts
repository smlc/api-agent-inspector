import { describe, expect, it } from "vitest";
import {
  isArtifactReference,
  normalizeArtifactReference,
  serializeArtifactReference,
  validateArtifactReference,
  type ArtifactReference,
  type ArtifactReferenceValidationIssue,
} from "./artifact_reference.js";

const validReference = {
  storage: "r2",
  key: "tenant/eval/run/attempt-1/workspace/server.go",
  contentType: "text/plain",
  size: 12,
  sha256: "ab".repeat(32),
  redaction: "none",
} satisfies ArtifactReference;

function validate(value: unknown): ArtifactReferenceValidationIssue[] {
  return validateArtifactReference(value, "artifacts[0]");
}

describe("artifact reference validation", () => {
  it("accepts a complete reference", () => {
    expect(validate(validReference)).toEqual([]);
  });

  it("requires a lowercase hex SHA-256 digest", () => {
    expect(validate({ ...validReference, sha256: "AB".repeat(32) })).toEqual([
      {
        field: "artifacts[0].sha256",
        message: "must be a lowercase hex SHA-256 digest",
      },
    ]);
    expect(validate({ ...validReference, sha256: "ab" })).toHaveLength(1);
    expect(validate({ ...validReference, sha256: undefined })).toHaveLength(1);
  });

  it("accepts only known redaction statuses", () => {
    expect(validate({ ...validReference, redaction: "text_redacted" })).toEqual(
      [],
    );
    expect(validate({ ...validReference, redaction: "refused" })).toEqual([
      {
        field: "artifacts[0].redaction",
        message: "must be a supported redaction status",
      },
    ]);
  });

  it("reports every missing field of a bare object", () => {
    expect(validate({}).map((issue) => issue.field)).toEqual([
      "artifacts[0].storage",
      "artifacts[0].key",
      "artifacts[0].contentType",
      "artifacts[0].size",
      "artifacts[0].sha256",
      "artifacts[0].redaction",
    ]);
  });
});

describe("artifact reference contract", () => {
  it("recognizes only complete references", () => {
    expect(isArtifactReference(validReference)).toBe(true);
    expect(
      isArtifactReference({ ...validReference, redaction: "refused" }),
    ).toBe(false);
  });

  it("normalizes to the known fields and drops anything else", () => {
    const withExtra = { ...validReference, extra: "dropped" };

    expect(normalizeArtifactReference(withExtra)).toEqual(validReference);
  });

  it("refuses to normalize an invalid reference", () => {
    expect(() =>
      normalizeArtifactReference({ ...validReference, sha256: "AB" }),
    ).toThrow("artifact.sha256");
  });

  it("serializes a reference as the JSON of its normalized form", () => {
    expect(JSON.parse(serializeArtifactReference(validReference))).toEqual(
      validReference,
    );
  });
});
