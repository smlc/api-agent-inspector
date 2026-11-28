import { describe, expect, it } from "vitest";
import {
  validateArtifactReference,
  type ArtifactReferenceValidationIssue,
} from "./artifact_reference.js";

const validReference = {
  storage: "r2",
  key: "tenant/eval/run/attempt-1/workspace/server.go",
  contentType: "text/plain",
  size: 12,
  sha256: "ab".repeat(32),
  redaction: "none",
};

function validate(value: unknown): ArtifactReferenceValidationIssue[] {
  const issues: ArtifactReferenceValidationIssue[] = [];
  validateArtifactReference(value, "artifacts[0]", issues);
  return issues;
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
