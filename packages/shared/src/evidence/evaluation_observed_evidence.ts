import { isRecord } from "../common/guards.js";
import type { ArtifactReference } from "../artifacts/artifact_reference.js";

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
}

export interface EvaluationObservedEvidence {
  repository: ObservedRepository;
  runtime: ObservedRuntime;
  dependencies: ObservedDependency[];
  commands: ObservedCommand[];
  sdkUsage: ObservedSdkUsage[];
  apiInteractions: ObservedApiInteraction[];
  artifacts: ArtifactReference[];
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

export function validateEvaluationObservedEvidence(
  value: unknown,
): ObservedEvidenceValidationIssue[] {
  const issues: ObservedEvidenceValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "evidence", message: "must be an object" }];
  }

  if (!isRecord(value.repository)) {
    issues.push({ field: "repository", message: "must be an object" });
  } else {
    validateObservedText(value.repository.snapshotDigest, "repository.snapshotDigest", issues);
  }

  if (!isRecord(value.runtime)) {
    issues.push({ field: "runtime", message: "must be an object" });
  } else {
    validateObservedText(value.runtime.name, "runtime.name", issues);
    validateObservedText(value.runtime.version, "runtime.version", issues);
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
      validateObservedText(dependency.name, `dependencies[${index}].name`, issues);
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
      validateObservedText(command.command, `commands[${index}].command`, issues);
      validateObservedNumber(command.exitCode, `commands[${index}].exitCode`, issues);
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
      validateObservedText(usage.packageName, `sdkUsage[${index}].packageName`, issues);
      if (usage.version !== null) {
        validateObservedText(usage.version, `sdkUsage[${index}].version`, issues);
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
      validateObservedText(interaction.method, `apiInteractions[${index}].method`, issues);
      validateObservedText(interaction.path, `apiInteractions[${index}].path`, issues);
      validateObservedNumber(
        interaction.statusCode,
        `apiInteractions[${index}].statusCode`,
        issues,
      );
    });
  }

  if (!Array.isArray(value.artifacts)) {
    issues.push({ field: "artifacts", message: "must be an array" });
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
    repository: { snapshotDigest: value.repository.snapshotDigest.trim() },
    runtime: {
      name: value.runtime.name.trim(),
      version: value.runtime.version.trim(),
    },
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
    })),
    artifacts: [...value.artifacts],
  };
}

export function serializeEvaluationObservedEvidence(
  value: EvaluationObservedEvidence,
): string {
  return JSON.stringify(normalizeEvaluationObservedEvidence(value));
}
