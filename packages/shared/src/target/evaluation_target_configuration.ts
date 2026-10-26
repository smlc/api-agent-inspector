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

const allowedHostnamePattern =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$/i;

function isAllowedHostname(value: string): boolean {
  return allowedHostnamePattern.test(value);
}

export function validateSdkTargetPin(
  value: unknown,
): TargetConfigurationValidationIssue[] {
  const issues: TargetConfigurationValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "sdk", message: "must be an object" }];
  }

  validateIdentifier(value.packageName, "sdk.packageName", issues);
  addPinIssues(issues, "sdk.version", value.version);

  return issues;
}

export function validateTaskTargetPin(
  value: unknown,
): TargetConfigurationValidationIssue[] {
  const issues: TargetConfigurationValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "task", message: "must be an object" }];
  }

  validateIdentifier(value.key, "task.key", issues);
  addPinIssues(issues, "task.definition", value.definition);

  return issues;
}

export function validateGraderTargetPin(
  value: unknown,
): TargetConfigurationValidationIssue[] {
  const issues: TargetConfigurationValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "grader", message: "must be an object" }];
  }

  validateIdentifier(value.id, "grader.id", issues);
  addPinIssues(issues, "grader.version", value.version);

  return issues;
}

export function validateExecutionPolicyTarget(
  value: unknown,
): TargetConfigurationValidationIssue[] {
  const issues: TargetConfigurationValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "execution", message: "must be an object" }];
  }

  addPinIssues(issues, "execution.runtime", value.runtime);
  validatePositiveNumber(value.timeoutMs, "execution.timeoutMs", issues);

  if (!isRecord(value.resourceLimits)) {
    issues.push({
      field: "execution.resourceLimits",
      message: "must be an object",
    });
  } else {
    validatePositiveNumber(
      value.resourceLimits.cpuCores,
      "execution.resourceLimits.cpuCores",
      issues,
    );
    validatePositiveNumber(
      value.resourceLimits.memoryMb,
      "execution.resourceLimits.memoryMb",
      issues,
    );
    validatePositiveNumber(
      value.resourceLimits.diskMb,
      "execution.resourceLimits.diskMb",
      issues,
    );
  }

  if (!isRecord(value.networkPolicy)) {
    issues.push({
      field: "execution.networkPolicy",
      message: "must be an object",
    });
  } else {
    if (typeof value.networkPolicy.allowInternet !== "boolean") {
      issues.push({
        field: "execution.networkPolicy.allowInternet",
        message: "must be a boolean",
      });
    }

    if (!Array.isArray(value.networkPolicy.allowedHosts)) {
      issues.push({
        field: "execution.networkPolicy.allowedHosts",
        message: "must be an array",
      });
    } else {
      value.networkPolicy.allowedHosts.forEach((host, index) => {
        const field = `execution.networkPolicy.allowedHosts[${index}]`;
        if (typeof host !== "string" || host.trim() === "") {
          issues.push({ field, message: "must be a non-empty string" });
          return;
        }
        if (!isAllowedHostname(host.trim())) {
          issues.push({
            field,
            message:
              "must be a hostname without a scheme, path, or wildcard pattern",
          });
        }
      });
    }
  }

  return issues;
}

export function validateEvaluationTargetConfiguration(
  value: unknown,
): TargetConfigurationValidationIssue[] {
  if (!isRecord(value)) {
    return [{ field: "configuration", message: "must be an object" }];
  }

  const issues: TargetConfigurationValidationIssue[] = [];

  addPinIssues(issues, "api", value.api);
  addPinIssues(issues, "documentation", value.documentation);
  issues.push(...validateSdkTargetPin(value.sdk));
  issues.push(...validateTaskTargetPin(value.task));
  issues.push(...validateGraderTargetPin(value.grader));
  issues.push(...validateExecutionPolicyTarget(value.execution));

  return issues;
}

export function isEvaluationTargetConfiguration(
  value: unknown,
): value is EvaluationTargetConfiguration {
  return validateEvaluationTargetConfiguration(value).length === 0;
}

export function normalizeSdkTargetPin(value: SdkTargetPin): SdkTargetPin {
  return {
    packageName: value.packageName.trim(),
    version: normalizeImmutableVersionPin(value.version),
  };
}

export function normalizeTaskTargetPin(value: TaskTargetPin): TaskTargetPin {
  return {
    key: value.key.trim(),
    definition: normalizeImmutableVersionPin(value.definition),
  };
}

export function normalizeGraderTargetPin(
  value: GraderTargetPin,
): GraderTargetPin {
  return {
    id: value.id.trim(),
    version: normalizeImmutableVersionPin(value.version),
  };
}

export function normalizeExecutionPolicyTarget(
  value: ExecutionPolicyTarget,
): ExecutionPolicyTarget {
  return {
    runtime: normalizeImmutableVersionPin(value.runtime),
    timeoutMs: value.timeoutMs,
    resourceLimits: {
      cpuCores: value.resourceLimits.cpuCores,
      memoryMb: value.resourceLimits.memoryMb,
      diskMb: value.resourceLimits.diskMb,
    },
    networkPolicy: {
      allowInternet: value.networkPolicy.allowInternet,
      allowedHosts: [...value.networkPolicy.allowedHosts]
        .map((host) => host.trim())
        .sort(),
    },
  };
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
    sdk: normalizeSdkTargetPin(value.sdk),
    task: normalizeTaskTargetPin(value.task),
    grader: normalizeGraderTargetPin(value.grader),
    execution: normalizeExecutionPolicyTarget(value.execution),
  };
}

export function serializeEvaluationTargetConfiguration(
  value: EvaluationTargetConfiguration,
): string {
  return JSON.stringify(normalizeEvaluationTargetConfiguration(value));
}
