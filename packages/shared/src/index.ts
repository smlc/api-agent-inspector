export const evaluationAgentIds = ["codex", "claude-code", "opencode"] as const;
export type EvaluationAgentId = (typeof evaluationAgentIds)[number];

export const evaluationAreaIds = ["core", "sdk", "errors", "webhooks"] as const;
export type EvaluationAreaId = (typeof evaluationAreaIds)[number];

export const evaluationAuthMethods = [
  "bearer_token",
  "api_key",
  "basic_auth",
] as const;
export type EvaluationAuthMethod = (typeof evaluationAuthMethods)[number];

export const webhookTriggers = ["sandbox_transaction", "manual_url"] as const;
export type WebhookTrigger = (typeof webhookTriggers)[number];

export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface ImmutableVersionPin {
  displayValue: string;
  immutableRef: string;
  digest?: string;
  source: string;
  owner: string;
}

export interface PinValidationIssue {
  field: keyof ImmutableVersionPin;
  message: string;
}

const mutableReferenceAliases = new Set(["head", "latest", "main", "master"]);
const secretLikeValue = /(api[_-]?key|credential|password|secret|token)/i;
const sha256Digest = /^sha256:[a-f0-9]{64}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateRequiredText(
  value: unknown,
  field: keyof ImmutableVersionPin,
  issues: PinValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

export function validateImmutableVersionPin(value: unknown): PinValidationIssue[] {
  const issues: PinValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "displayValue", message: "must be an object" }];
  }

  validateRequiredText(value.displayValue, "displayValue", issues);
  validateRequiredText(value.immutableRef, "immutableRef", issues);
  validateRequiredText(value.source, "source", issues);
  validateRequiredText(value.owner, "owner", issues);

  if (typeof value.immutableRef === "string") {
    const reference = value.immutableRef.trim().toLowerCase();
    if (mutableReferenceAliases.has(reference)) {
      issues.push({
        field: "immutableRef",
        message: "must not use a mutable reference alias",
      });
    }
  }

  if (value.digest !== undefined) {
    if (typeof value.digest !== "string" || !sha256Digest.test(value.digest.trim())) {
      issues.push({
        field: "digest",
        message: "must be a SHA-256 digest in sha256:<hex> format",
      });
    }
  }

  for (const field of ["displayValue", "immutableRef", "source", "owner"] as const) {
    if (typeof value[field] === "string" && secretLikeValue.test(value[field])) {
      issues.push({ field, message: "must not contain secret-like metadata" });
    }
  }

  return issues;
}

export function isImmutableVersionPin(value: unknown): value is ImmutableVersionPin {
  return validateImmutableVersionPin(value).length === 0;
}

export function normalizeImmutableVersionPin(
  value: ImmutableVersionPin,
): ImmutableVersionPin {
  const issues = validateImmutableVersionPin(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid immutable version pin: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    displayValue: value.displayValue.trim(),
    immutableRef: value.immutableRef.trim(),
    ...(value.digest === undefined ? {} : { digest: value.digest.trim().toLowerCase() }),
    source: value.source.trim(),
    owner: value.owner.trim(),
  };
}

export function serializeImmutableVersionPin(value: ImmutableVersionPin): string {
  const normalized = normalizeImmutableVersionPin(value);
  return JSON.stringify(normalized);
}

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

export interface EvaluationConfigurationSnapshot {
  apiId: string;
  apiVersion: string;
  agentIds: EvaluationAgentId[];
  areaIds: EvaluationAreaId[];
  taskKeys: string[];
  sdk: {
    name: string;
    version: string;
  };
  authentication: {
    method: EvaluationAuthMethod;
  };
  sandbox: {
    url: string;
  };
  webhook: {
    event: string;
    trigger: WebhookTrigger;
  } | null;
  scenario: string | null;
}

export interface ArtifactReference {
  storage: "r2";
  key: string;
  contentType: string;
  size: number;
}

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

export interface EvaluationRunAttemptResult {
  outcome: "skipped";
  reason: "sandbox_execution_out_of_scope";
}

export interface StatusPeriod<TStatus extends string> {
  status: TStatus;
  createdAt: string;
  updatedAt: string;
  endedAt: string | null;
  durationMs: number | null;
}

export interface CreateEvaluationRequest {
  apiId: string;
  agentIds: EvaluationAgentId[];
  areaIds: EvaluationAreaId[];
  apiVersion: string;
  sdk: {
    name: string;
    version: string;
  };
  authentication: {
    method: EvaluationAuthMethod;
  };
  sandbox: {
    url: string;
  };
  webhook?: {
    event: string;
    trigger: WebhookTrigger;
  };
  scenario?: string;
}

export interface EvaluationRunSummary {
  id: string;
  agentId: EvaluationAgentId;
  taskKey: string;
  status: EvaluationRunStatus;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusPeriod<EvaluationRunStatus>[];
}

export const dispatchRequestPath = "/internal/dispatch";

export interface DispatchRunRequest {
  runId: string;
  runInternalId: number;
  attempt: number;
}

export interface DispatchEvaluationRequest {
  evaluationId: string;
  tenantId: string;
  runs: DispatchRunRequest[];
}

export interface EvaluationRunQueueMessage extends DispatchRunRequest {
  evaluationId: string;
  tenantId: string;
}

export interface CreateEvaluationResponse {
  id: string;
  status: EvaluationStatus;
  createdAt: string;
  updatedAt: string;
  statusHistory: StatusPeriod<EvaluationStatus>[];
  runCount: number;
  runs: EvaluationRunSummary[];
}
