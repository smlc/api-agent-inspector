import { isRecord } from "../common/guards.js";
import type { JsonValue } from "../common/json.js";
import type { ArtifactReference } from "../artifacts/artifact_reference.js";
import {
  normalizeEvaluationObservedEvidence,
  validateEvaluationObservedEvidence,
} from "../evidence/evaluation_observed_evidence.js";
import type { EvaluationObservedEvidence } from "../evidence/evaluation_observed_evidence.js";

export const evaluationStatuses = [
  "queued",
  "provisioning",
  "running",
  "grading",
  "collecting_evidence",
  "completed",
  "failed",
  "timed_out",
  "cancelled",
] as const;
export type EvaluationStatus = (typeof evaluationStatuses)[number];

export const activeEvaluationStatuses = [
  "queued",
  "provisioning",
  "running",
  "grading",
  "collecting_evidence",
] as const satisfies readonly EvaluationStatus[];

export const evaluationRunStatuses = [
  "queued",
  "claimed",
  "provisioning",
  "running",
  "grading",
  "completed",
  "skipped",
  "failed",
  "timed_out",
  "cancelled",
] as const;
export type EvaluationRunStatus = (typeof evaluationRunStatuses)[number];

export const evaluationRunAttemptStatuses = [
  "queued",
  "claimed",
  "completed",
  "skipped",
  "failed",
  "timed_out",
  "cancelled",
  "expired",
] as const;
export type EvaluationRunAttemptStatus =
  (typeof evaluationRunAttemptStatuses)[number];

export interface StatusPeriod<TStatus extends string> {
  status: TStatus;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  durationMs: number | null;
}

export const evaluationRunAttemptOutcomes = [
  "completed",
  "failed",
  "skipped",
  "timed_out",
  "cancelled",
] as const;
export type EvaluationRunAttemptOutcome =
  (typeof evaluationRunAttemptOutcomes)[number];

export const evaluationRunFailureCategories = [
  "api_dx",
  "agent",
  "environment",
  "infrastructure",
  "configuration",
  "grader",
] as const;
export type EvaluationRunFailureCategory =
  (typeof evaluationRunFailureCategories)[number];

export const graderResultStatuses = ["pass", "fail", "partial"] as const;
export type GraderResultStatus = (typeof graderResultStatuses)[number];

export interface EvaluationRunEvidence {
  kind: string;
  expected: JsonValue | null;
  observed: JsonValue | null;
  artifacts: ArtifactReference[];
}

export interface EvaluationRunAttemptResult {
  outcome: EvaluationRunAttemptOutcome;
  reason: string | null;
  failureCategory: EvaluationRunFailureCategory | null;
  graderId: string | null;
  graderStatus: GraderResultStatus | null;
  graderExplanation: string | null;
  durationMs: number | null;
  evidence: EvaluationRunEvidence[];
  observedEvidence: EvaluationObservedEvidence | null;
}

export interface EvaluationRunAttemptResultValidationIssue {
  field: string;
  message: string;
}

const gradedOutcomes: ReadonlyArray<EvaluationRunAttemptOutcome> = [
  "completed",
  "failed",
];

function validateOptionalText(
  value: unknown,
  field: string,
  issues: EvaluationRunAttemptResultValidationIssue[],
) {
  if (value === null) {
    return;
  }
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string or null" });
  }
}

function validateArtifactReference(
  value: unknown,
  field: string,
  issues: EvaluationRunAttemptResultValidationIssue[],
) {
  if (!isRecord(value)) {
    issues.push({ field, message: "must be an object" });
    return;
  }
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
}

export function validateEvaluationRunAttemptResult(
  value: unknown,
): EvaluationRunAttemptResultValidationIssue[] {
  const issues: EvaluationRunAttemptResultValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "result", message: "must be an object" }];
  }

  const outcome = value.outcome;
  if (
    typeof outcome !== "string" ||
    !evaluationRunAttemptOutcomes.includes(
      outcome as EvaluationRunAttemptOutcome,
    )
  ) {
    issues.push({ field: "outcome", message: "must be a supported outcome" });
  }

  validateOptionalText(value.reason, "reason", issues);

  if (
    value.failureCategory !== null &&
    (typeof value.failureCategory !== "string" ||
      !evaluationRunFailureCategories.includes(
        value.failureCategory as EvaluationRunFailureCategory,
      ))
  ) {
    issues.push({
      field: "failureCategory",
      message: "must be a supported failure category or null",
    });
  }

  validateOptionalText(value.graderId, "graderId", issues);
  validateOptionalText(value.graderExplanation, "graderExplanation", issues);

  if (
    value.graderStatus !== null &&
    (typeof value.graderStatus !== "string" ||
      !graderResultStatuses.includes(value.graderStatus as GraderResultStatus))
  ) {
    issues.push({
      field: "graderStatus",
      message: "must be a supported grader status or null",
    });
  }

  if (
    value.durationMs !== null &&
    (typeof value.durationMs !== "number" ||
      !Number.isFinite(value.durationMs) ||
      value.durationMs < 0)
  ) {
    issues.push({
      field: "durationMs",
      message: "must be a non-negative finite number or null",
    });
  }

  if (!Array.isArray(value.evidence)) {
    issues.push({ field: "evidence", message: "must be an array" });
  } else {
    value.evidence.forEach((entry, index) => {
      const prefix = `evidence[${index}]`;
      if (!isRecord(entry)) {
        issues.push({ field: prefix, message: "must be an object" });
        return;
      }
      if (typeof entry.kind !== "string" || entry.kind.trim() === "") {
        issues.push({
          field: `${prefix}.kind`,
          message: "must be a non-empty string",
        });
      }
      if (!Array.isArray(entry.artifacts)) {
        issues.push({
          field: `${prefix}.artifacts`,
          message: "must be an array",
        });
      } else {
        entry.artifacts.forEach((artifact, artifactIndex) => {
          validateArtifactReference(
            artifact,
            `${prefix}.artifacts[${artifactIndex}]`,
            issues,
          );
        });
      }
    });
  }

  if (value.observedEvidence !== null) {
    for (const issue of validateEvaluationObservedEvidence(
      value.observedEvidence,
    )) {
      issues.push({
        field: `observedEvidence.${issue.field}`,
        message: issue.message,
      });
    }
  }

  const outcomeIsSupported =
    typeof outcome === "string" &&
    evaluationRunAttemptOutcomes.includes(
      outcome as EvaluationRunAttemptOutcome,
    );
  const hasGrader =
    value.graderId !== null &&
    value.graderStatus !== null &&
    value.observedEvidence !== null;
  const hasReason =
    typeof value.reason === "string" && value.reason.trim() !== "";

  if (outcome === "completed" && !hasGrader) {
    issues.push({
      field: "graderId",
      message: "is required for completed outcomes",
    });
    issues.push({
      field: "observedEvidence",
      message: "is required for completed outcomes",
    });
  }

  if (
    outcomeIsSupported &&
    !gradedOutcomes.includes(outcome as EvaluationRunAttemptOutcome) &&
    !hasReason
  ) {
    issues.push({
      field: "reason",
      message: "is required for non-graded outcomes",
    });
  }

  if (outcome === "failed" && !hasGrader && !hasReason) {
    issues.push({
      field: "reason",
      message: "is required when no graded result is present",
    });
  }

  return issues;
}

export function isEvaluationRunAttemptResult(
  value: unknown,
): value is EvaluationRunAttemptResult {
  return validateEvaluationRunAttemptResult(value).length === 0;
}

export function normalizeEvaluationRunAttemptResult(
  value: EvaluationRunAttemptResult,
): EvaluationRunAttemptResult {
  const issues = validateEvaluationRunAttemptResult(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid evaluation run attempt result: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    outcome: value.outcome,
    reason: value.reason === null ? null : value.reason.trim(),
    failureCategory: value.failureCategory,
    graderId: value.graderId === null ? null : value.graderId.trim(),
    graderStatus: value.graderStatus,
    graderExplanation:
      value.graderExplanation === null ? null : value.graderExplanation.trim(),
    durationMs: value.durationMs,
    evidence: value.evidence.map((entry) => ({
      kind: entry.kind.trim(),
      expected: entry.expected,
      observed: entry.observed,
      artifacts: [...entry.artifacts],
    })),
    observedEvidence:
      value.observedEvidence === null
        ? null
        : normalizeEvaluationObservedEvidence(value.observedEvidence),
  };
}

export function serializeEvaluationRunAttemptResult(
  value: EvaluationRunAttemptResult,
): string {
  return JSON.stringify(normalizeEvaluationRunAttemptResult(value));
}
