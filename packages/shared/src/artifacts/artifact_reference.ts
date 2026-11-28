import { isRecord } from "../common/guards.js";

export const artifactRedactionStatuses = ["none", "text_redacted"] as const;

export type ArtifactRedactionStatus =
  (typeof artifactRedactionStatuses)[number];

export interface ArtifactReference {
  storage: "r2";
  key: string;
  contentType: string;
  size: number;
  sha256: string;
  redaction: ArtifactRedactionStatus;
}

export interface ArtifactReferenceValidationIssue {
  field: string;
  message: string;
}

const sha256Hex = /^[0-9a-f]{64}$/;

export function validateArtifactReference(
  value: unknown,
  field = "artifact",
): ArtifactReferenceValidationIssue[] {
  if (!isRecord(value)) {
    return [{ field, message: "must be an object" }];
  }

  const issues: ArtifactReferenceValidationIssue[] = [];
  if (value.storage !== "r2") {
    issues.push({
      field: `${field}.storage`,
      message: "must be a supported store",
    });
  }
  if (typeof value.key !== "string" || value.key.trim() === "") {
    issues.push({
      field: `${field}.key`,
      message: "must be a non-empty string",
    });
  }
  if (
    typeof value.contentType !== "string" ||
    value.contentType.trim() === ""
  ) {
    issues.push({
      field: `${field}.contentType`,
      message: "must be a non-empty string",
    });
  }
  if (
    typeof value.size !== "number" ||
    !Number.isFinite(value.size) ||
    value.size < 0
  ) {
    issues.push({
      field: `${field}.size`,
      message: "must be a non-negative finite number",
    });
  }
  if (typeof value.sha256 !== "string" || !sha256Hex.test(value.sha256)) {
    issues.push({
      field: `${field}.sha256`,
      message: "must be a lowercase hex SHA-256 digest",
    });
  }
  if (
    typeof value.redaction !== "string" ||
    !artifactRedactionStatuses.includes(
      value.redaction as ArtifactRedactionStatus,
    )
  ) {
    issues.push({
      field: `${field}.redaction`,
      message: "must be a supported redaction status",
    });
  }
  return issues;
}

export function isArtifactReference(
  value: unknown,
): value is ArtifactReference {
  return validateArtifactReference(value).length === 0;
}

export function normalizeArtifactReference(
  value: ArtifactReference,
): ArtifactReference {
  const issues = validateArtifactReference(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid artifact reference: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    storage: value.storage,
    key: value.key,
    contentType: value.contentType,
    size: value.size,
    sha256: value.sha256,
    redaction: value.redaction,
  };
}

export function serializeArtifactReference(value: ArtifactReference): string {
  return JSON.stringify(normalizeArtifactReference(value));
}
