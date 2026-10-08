import { isRecord } from "../common/guards.js";
import {
  normalizeImmutableVersionPin,
  validateImmutableVersionPin,
} from "../pins/immutable_version_pin.js";
import type { ImmutableVersionPin } from "../pins/immutable_version_pin.js";

export interface SdkTargetPin {
  packageName: string;
  version: ImmutableVersionPin;
}

export interface TaskTargetPin {
  key: string;
  definition: ImmutableVersionPin;
}

export interface GraderTargetPin {
  id: string;
  version: ImmutableVersionPin;
}

export interface ExecutionPolicyTarget {
  runtime: ImmutableVersionPin;
  timeoutMs: number;
  resourceLimits: {
    cpuCores: number;
    memoryMb: number;
    diskMb: number;
  };
  networkPolicy: {
    allowInternet: boolean;
    allowedHosts: string[];
  };
}

export interface EvaluationTargetConfiguration {
  api: ImmutableVersionPin;
  documentation: ImmutableVersionPin;
  sdk: SdkTargetPin;
  task: TaskTargetPin;
  grader: GraderTargetPin;
  execution: ExecutionPolicyTarget;
}

export interface TargetConfigurationValidationIssue {
  field: string;
  message: string;
}

function addPinIssues(
  issues: TargetConfigurationValidationIssue[],
  field: string,
  value: unknown,
) {
  for (const issue of validateImmutableVersionPin(value)) {
    issues.push({ field: `${field}.${issue.field}`, message: issue.message });
  }
}

function validateIdentifier(
  value: unknown,
  field: string,
  issues: TargetConfigurationValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validatePositiveNumber(
  value: unknown,
  field: string,
  issues: TargetConfigurationValidationIssue[],
) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    issues.push({ field, message: "must be a positive finite number" });
  }
}

export function validateEvaluationTargetConfiguration(
  value: unknown,
): TargetConfigurationValidationIssue[] {
  const issues: TargetConfigurationValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "configuration", message: "must be an object" }];
  }

  addPinIssues(issues, "api", value.api);
  addPinIssues(issues, "documentation", value.documentation);

  if (!isRecord(value.sdk)) {
    issues.push({ field: "sdk", message: "must be an object" });
  } else {
    validateIdentifier(value.sdk.packageName, "sdk.packageName", issues);
    addPinIssues(issues, "sdk.version", value.sdk.version);
  }

  if (!isRecord(value.task)) {
    issues.push({ field: "task", message: "must be an object" });
  } else {
    validateIdentifier(value.task.key, "task.key", issues);
    addPinIssues(issues, "task.definition", value.task.definition);
  }

  if (!isRecord(value.grader)) {
    issues.push({ field: "grader", message: "must be an object" });
  } else {
    validateIdentifier(value.grader.id, "grader.id", issues);
    addPinIssues(issues, "grader.version", value.grader.version);
  }

  if (!isRecord(value.execution)) {
    issues.push({ field: "execution", message: "must be an object" });
  } else {
    addPinIssues(issues, "execution.runtime", value.execution.runtime);
    validatePositiveNumber(value.execution.timeoutMs, "execution.timeoutMs", issues);

    if (!isRecord(value.execution.resourceLimits)) {
      issues.push({
        field: "execution.resourceLimits",
        message: "must be an object",
      });
    } else {
      validatePositiveNumber(
        value.execution.resourceLimits.cpuCores,
        "execution.resourceLimits.cpuCores",
        issues,
      );
      validatePositiveNumber(
        value.execution.resourceLimits.memoryMb,
        "execution.resourceLimits.memoryMb",
        issues,
      );
      validatePositiveNumber(
        value.execution.resourceLimits.diskMb,
        "execution.resourceLimits.diskMb",
        issues,
      );
    }

    if (!isRecord(value.execution.networkPolicy)) {
      issues.push({
        field: "execution.networkPolicy",
        message: "must be an object",
      });
    } else {
      if (typeof value.execution.networkPolicy.allowInternet !== "boolean") {
        issues.push({
          field: "execution.networkPolicy.allowInternet",
          message: "must be a boolean",
        });
      }

      if (!Array.isArray(value.execution.networkPolicy.allowedHosts)) {
        issues.push({
          field: "execution.networkPolicy.allowedHosts",
          message: "must be an array",
        });
      } else {
        value.execution.networkPolicy.allowedHosts.forEach((host, index) => {
          if (typeof host !== "string" || host.trim() === "") {
            issues.push({
              field: `execution.networkPolicy.allowedHosts[${index}]`,
              message: "must be a non-empty string",
            });
          }
        });
      }
    }
  }

  return issues;
}

export function isEvaluationTargetConfiguration(
  value: unknown,
): value is EvaluationTargetConfiguration {
  return validateEvaluationTargetConfiguration(value).length === 0;
}

export function normalizeEvaluationTargetConfiguration(
  value: EvaluationTargetConfiguration,
): EvaluationTargetConfiguration {
  const issues = validateEvaluationTargetConfiguration(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid evaluation target configuration: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    api: normalizeImmutableVersionPin(value.api),
    documentation: normalizeImmutableVersionPin(value.documentation),
    sdk: {
      packageName: value.sdk.packageName.trim(),
      version: normalizeImmutableVersionPin(value.sdk.version),
    },
    task: {
      key: value.task.key.trim(),
      definition: normalizeImmutableVersionPin(value.task.definition),
    },
    grader: {
      id: value.grader.id.trim(),
      version: normalizeImmutableVersionPin(value.grader.version),
    },
    execution: {
      runtime: normalizeImmutableVersionPin(value.execution.runtime),
      timeoutMs: value.execution.timeoutMs,
      resourceLimits: {
        cpuCores: value.execution.resourceLimits.cpuCores,
        memoryMb: value.execution.resourceLimits.memoryMb,
        diskMb: value.execution.resourceLimits.diskMb,
      },
      networkPolicy: {
        allowInternet: value.execution.networkPolicy.allowInternet,
        allowedHosts: [...value.execution.networkPolicy.allowedHosts]
          .map((host) => host.trim())
          .sort(),
      },
    },
  };
}

export function serializeEvaluationTargetConfiguration(
  value: EvaluationTargetConfiguration,
): string {
  return JSON.stringify(normalizeEvaluationTargetConfiguration(value));
}
