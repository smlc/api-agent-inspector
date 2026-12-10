import { isRecord } from "../common/guards.js";
import {
  validateArtifactReference,
  type ArtifactReference,
} from "../artifacts/artifact_reference.js";

export interface ObservedRepository {
  snapshotDigest: string;
}

export interface ObservedRuntime {
  name: string;
  version: string;
}

export interface ObservedDependency {
  name: string;
  version: string;
}

export interface ObservedCommand {
  command: string;
  exitCode: number;
  durationMs: number;
}

export interface ObservedSdkUsage {
  packageName: string;
  version: string | null;
}

export interface ObservedApiInteraction {
  method: string;
  path: string;
  statusCode: number;
  host?: string;
  requestBody?: string;
  responseBody?: string;
  durationMs?: number;
}

export const artifactDiagnosticReasons = [
  "binary_not_sanitizable",
  "invalid_utf8",
  "encoded_secret_detected",
  "collection_failed",
] as const;

export type ArtifactDiagnosticReason =
  (typeof artifactDiagnosticReasons)[number];

export interface ArtifactDiagnostic {
  path: string;
  reason: ArtifactDiagnosticReason;
}

export interface EvaluationObservedEvidence {
  repository?: ObservedRepository;
  runtime?: ObservedRuntime;
  dependencies: ObservedDependency[];
  commands: ObservedCommand[];
  sdkUsage: ObservedSdkUsage[];
  apiInteractions: ObservedApiInteraction[];
  artifacts: ArtifactReference[];
  artifactDiagnostics?: ArtifactDiagnostic[];
}

export interface ObservedEvidenceValidationIssue {
  field: string;
  message: string;
}

function validateObservedText(
  value: unknown,
  field: string,
  issues: ObservedEvidenceValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validateObservedNumber(
  value: unknown,
  field: string,
  issues: ObservedEvidenceValidationIssue[],
) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    issues.push({ field, message: "must be a finite number" });
  }
}

function validateObservedDuration(
  value: unknown,
  field: string,
  issues: ObservedEvidenceValidationIssue[],
) {
  validateObservedNumber(value, field, issues);
  if (typeof value === "number" && Number.isFinite(value) && value < 0) {
    issues.push({ field, message: "must not be negative" });
  }
}

const httpMethodToken = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

function validateObservedMethod(
  value: unknown,
  field: string,
  issues: ObservedEvidenceValidationIssue[],
) {
  validateObservedText(value, field, issues);
  if (
    typeof value === "string" &&
    value.trim() !== "" &&
    !httpMethodToken.test(value.trim())
  ) {
    issues.push({ field, message: "must be a valid HTTP method token" });
  }
}

function validateObservedStatusCode(
  value: unknown,
  field: string,
  issues: ObservedEvidenceValidationIssue[],
) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 100 ||
    value > 599
  ) {
    issues.push({ field, message: "must be an integer HTTP status code" });
  }
}

const observedHostPattern =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::\d{1,5})?$/i;

function validateObservedHost(
  value: unknown,
  field: string,
  issues: ObservedEvidenceValidationIssue[],
) {
  validateObservedText(value, field, issues);
  if (
    typeof value === "string" &&
    value.trim() !== "" &&
    !observedHostPattern.test(value.trim())
  ) {
    issues.push({ field, message: "must be a valid host" });
  }
}

export function validateEvaluationObservedEvidence(
  value: unknown,
): ObservedEvidenceValidationIssue[] {
  const issues: ObservedEvidenceValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "evidence", message: "must be an object" }];
  }

  if (value.repository !== undefined) {
    if (!isRecord(value.repository)) {
      issues.push({ field: "repository", message: "must be an object" });
    } else {
      validateObservedText(
        value.repository.snapshotDigest,
        "repository.snapshotDigest",
        issues,
      );
    }
  }

  if (value.runtime !== undefined) {
    if (!isRecord(value.runtime)) {
      issues.push({ field: "runtime", message: "must be an object" });
    } else {
      validateObservedText(value.runtime.name, "runtime.name", issues);
      validateObservedText(value.runtime.version, "runtime.version", issues);
    }
  }

  if (!Array.isArray(value.dependencies)) {
    issues.push({ field: "dependencies", message: "must be an array" });
  } else {
    value.dependencies.forEach((dependency, index) => {
      if (!isRecord(dependency)) {
        issues.push({
          field: `dependencies[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateObservedText(
        dependency.name,
        `dependencies[${index}].name`,
        issues,
      );
      validateObservedText(
        dependency.version,
        `dependencies[${index}].version`,
        issues,
      );
    });
  }

  if (!Array.isArray(value.commands)) {
    issues.push({ field: "commands", message: "must be an array" });
  } else {
    value.commands.forEach((command, index) => {
      if (!isRecord(command)) {
        issues.push({
          field: `commands[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateObservedText(
        command.command,
        `commands[${index}].command`,
        issues,
      );
      validateObservedNumber(
        command.exitCode,
        `commands[${index}].exitCode`,
        issues,
      );
      validateObservedDuration(
        command.durationMs,
        `commands[${index}].durationMs`,
        issues,
      );
    });
  }

  if (!Array.isArray(value.sdkUsage)) {
    issues.push({ field: "sdkUsage", message: "must be an array" });
  } else {
    value.sdkUsage.forEach((usage, index) => {
      if (!isRecord(usage)) {
        issues.push({
          field: `sdkUsage[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateObservedText(
        usage.packageName,
        `sdkUsage[${index}].packageName`,
        issues,
      );
      if (usage.version !== null) {
        validateObservedText(
          usage.version,
          `sdkUsage[${index}].version`,
          issues,
        );
      }
    });
  }

  if (!Array.isArray(value.apiInteractions)) {
    issues.push({ field: "apiInteractions", message: "must be an array" });
  } else {
    value.apiInteractions.forEach((interaction, index) => {
      if (!isRecord(interaction)) {
        issues.push({
          field: `apiInteractions[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateObservedMethod(
        interaction.method,
        `apiInteractions[${index}].method`,
        issues,
      );
      validateObservedText(
        interaction.path,
        `apiInteractions[${index}].path`,
        issues,
      );
      validateObservedStatusCode(
        interaction.statusCode,
        `apiInteractions[${index}].statusCode`,
        issues,
      );
      if (interaction.host !== undefined) {
        validateObservedHost(
          interaction.host,
          `apiInteractions[${index}].host`,
          issues,
        );
      }
      if (
        interaction.requestBody !== undefined &&
        typeof interaction.requestBody !== "string"
      ) {
        issues.push({
          field: `apiInteractions[${index}].requestBody`,
          message: "must be a string",
        });
      }
      if (
        interaction.responseBody !== undefined &&
        typeof interaction.responseBody !== "string"
      ) {
        issues.push({
          field: `apiInteractions[${index}].responseBody`,
          message: "must be a string",
        });
      }
      if (interaction.durationMs !== undefined) {
        validateObservedDuration(
          interaction.durationMs,
          `apiInteractions[${index}].durationMs`,
          issues,
        );
      }
    });
  }

  if (!Array.isArray(value.artifacts)) {
    issues.push({ field: "artifacts", message: "must be an array" });
  } else {
    value.artifacts.forEach((artifact, index) => {
      issues.push(
        ...validateArtifactReference(artifact, `artifacts[${index}]`),
      );
    });
  }

  if (value.artifactDiagnostics !== undefined) {
    if (!Array.isArray(value.artifactDiagnostics)) {
      issues.push({
        field: "artifactDiagnostics",
        message: "must be an array",
      });
    } else {
      value.artifactDiagnostics.forEach((diagnostic, index) => {
        if (!isRecord(diagnostic)) {
          issues.push({
            field: `artifactDiagnostics[${index}]`,
            message: "must be an object",
          });
          return;
        }
        validateObservedText(
          diagnostic.path,
          `artifactDiagnostics[${index}].path`,
          issues,
        );
        if (
          typeof diagnostic.reason !== "string" ||
          !artifactDiagnosticReasons.includes(
            diagnostic.reason as ArtifactDiagnosticReason,
          )
        ) {
          issues.push({
            field: `artifactDiagnostics[${index}].reason`,
            message: "must be a supported artifact diagnostic reason",
          });
        }
      });
    }
  }

  return issues;
}

export function isEvaluationObservedEvidence(
  value: unknown,
): value is EvaluationObservedEvidence {
  return validateEvaluationObservedEvidence(value).length === 0;
}

export function normalizeEvaluationObservedEvidence(
  value: EvaluationObservedEvidence,
): EvaluationObservedEvidence {
  const issues = validateEvaluationObservedEvidence(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid evaluation observed evidence: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    ...(value.repository === undefined
      ? {}
      : {
          repository: {
            snapshotDigest: value.repository.snapshotDigest.trim(),
          },
        }),
    ...(value.runtime === undefined
      ? {}
      : {
          runtime: {
            name: value.runtime.name.trim(),
            version: value.runtime.version.trim(),
          },
        }),
    dependencies: [...value.dependencies]
      .map((dependency) => ({
        name: dependency.name.trim(),
        version: dependency.version.trim(),
      }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    commands: value.commands.map((command) => ({
      command: command.command.trim(),
      exitCode: command.exitCode,
      durationMs: command.durationMs,
    })),
    sdkUsage: [...value.sdkUsage]
      .map((usage) => ({
        packageName: usage.packageName.trim(),
        version: usage.version === null ? null : usage.version.trim(),
      }))
      .sort((left, right) => left.packageName.localeCompare(right.packageName)),
    apiInteractions: value.apiInteractions.map((interaction) => ({
      method: interaction.method.trim().toUpperCase(),
      path: interaction.path.trim(),
      statusCode: interaction.statusCode,
      ...(interaction.host === undefined
        ? {}
        : { host: interaction.host.trim().toLowerCase() }),
      ...(interaction.requestBody === undefined
        ? {}
        : { requestBody: interaction.requestBody }),
      ...(interaction.responseBody === undefined
        ? {}
        : { responseBody: interaction.responseBody }),
      ...(interaction.durationMs === undefined
        ? {}
        : { durationMs: interaction.durationMs }),
    })),
    artifacts: [...value.artifacts],
    ...(value.artifactDiagnostics === undefined
      ? {}
      : {
          artifactDiagnostics: value.artifactDiagnostics.map((diagnostic) => ({
            path: diagnostic.path.trim(),
            reason: diagnostic.reason,
          })),
        }),
  };
}

export function serializeEvaluationObservedEvidence(
  value: EvaluationObservedEvidence,
): string {
  return JSON.stringify(normalizeEvaluationObservedEvidence(value));
}
