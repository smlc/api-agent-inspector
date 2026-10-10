import { isRecord } from "../common/guards.js";
import {
  evaluationAgentIds,
  evaluationAreaIds,
  evaluationAuthMethods,
  webhookTriggers,
} from "../common/ids.js";
import type {
  EvaluationAgentId,
  EvaluationAreaId,
  EvaluationAuthMethod,
  WebhookTrigger,
} from "../common/ids.js";
import {
  normalizeImmutableVersionPin,
  validateImmutableVersionPin,
} from "../pins/immutable_version_pin.js";
import type { ImmutableVersionPin } from "../pins/immutable_version_pin.js";
import {
  normalizeExecutionPolicyTarget,
  normalizeGraderTargetPin,
  normalizeSdkTargetPin,
  validateExecutionPolicyTarget,
  validateGraderTargetPin,
  validateSdkTargetPin,
} from "../target/evaluation_target_configuration.js";
import type {
  ExecutionPolicyTarget,
  GraderTargetPin,
  SdkTargetPin,
} from "../target/evaluation_target_configuration.js";
import {
  normalizeEvaluationCredentialProvisioning,
  validateEvaluationCredentialProvisioning,
} from "../credentials/evaluation_credential_provisioning.js";
import type { EvaluationCredentialProvisioning } from "../credentials/evaluation_credential_provisioning.js";

export interface EvaluationSharedPins {
  api: ImmutableVersionPin;
  documentation: ImmutableVersionPin;
  sdk: SdkTargetPin;
  execution: ExecutionPolicyTarget;
}

export interface EvaluationTaskSnapshot {
  key: string;
  definition: ImmutableVersionPin;
  grader: GraderTargetPin;
}

export interface EvaluationConfigurationSnapshot {
  apiId: string;
  agentIds: EvaluationAgentId[];
  areaIds: EvaluationAreaId[];
  authentication: { method: EvaluationAuthMethod };
  sandbox: { url: string };
  webhook: { event: string; trigger: WebhookTrigger } | null;
  scenario: string | null;
  shared: EvaluationSharedPins;
  tasks: EvaluationTaskSnapshot[];
  credentialProvisioning: EvaluationCredentialProvisioning[];
}

export interface ConfigurationSnapshotValidationIssue {
  field: string;
  message: string;
}

function validateText(
  value: unknown,
  field: string,
  issues: ConfigurationSnapshotValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validateEnumArray(
  value: unknown,
  field: string,
  allowed: readonly string[],
  issues: ConfigurationSnapshotValidationIssue[],
) {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push({ field, message: "must be a non-empty array" });
    return;
  }

  value.forEach((item, index) => {
    if (typeof item !== "string" || !allowed.includes(item)) {
      issues.push({
        field: `${field}[${index}]`,
        message: "must be a supported value",
      });
    }
  });
}

function addPinIssues(
  issues: ConfigurationSnapshotValidationIssue[],
  field: string,
  value: unknown,
) {
  for (const issue of validateImmutableVersionPin(value)) {
    issues.push({ field: `${field}.${issue.field}`, message: issue.message });
  }
}

function prefixIssues(
  issues: ConfigurationSnapshotValidationIssue[],
  prefix: string,
): ConfigurationSnapshotValidationIssue[] {
  return issues.map((issue) => ({
    field: `${prefix}.${issue.field}`,
    message: issue.message,
  }));
}

export function validateEvaluationConfigurationSnapshot(
  value: unknown,
): ConfigurationSnapshotValidationIssue[] {
  if (!isRecord(value)) {
    return [{ field: "snapshot", message: "must be an object" }];
  }

  const issues: ConfigurationSnapshotValidationIssue[] = [];

  validateText(value.apiId, "apiId", issues);
  validateEnumArray(value.agentIds, "agentIds", evaluationAgentIds, issues);
  validateEnumArray(value.areaIds, "areaIds", evaluationAreaIds, issues);

  if (!isRecord(value.authentication)) {
    issues.push({ field: "authentication", message: "must be an object" });
  } else if (!evaluationAuthMethods.includes(value.authentication.method as EvaluationAuthMethod)) {
    issues.push({
      field: "authentication.method",
      message: "must be a supported auth method",
    });
  }

  if (!isRecord(value.sandbox)) {
    issues.push({ field: "sandbox", message: "must be an object" });
  } else {
    validateText(value.sandbox.url, "sandbox.url", issues);
  }

  if (value.webhook !== null) {
    if (!isRecord(value.webhook)) {
      issues.push({ field: "webhook", message: "must be an object or null" });
    } else {
      validateText(value.webhook.event, "webhook.event", issues);
      if (!webhookTriggers.includes(value.webhook.trigger as WebhookTrigger)) {
        issues.push({
          field: "webhook.trigger",
          message: "must be a supported trigger",
        });
      }
    }
  }

  if (value.scenario !== null && typeof value.scenario !== "string") {
    issues.push({ field: "scenario", message: "must be a string or null" });
  }

  if (!isRecord(value.shared)) {
    issues.push({ field: "shared", message: "must be an object" });
  } else {
    addPinIssues(issues, "shared.api", value.shared.api);
    addPinIssues(issues, "shared.documentation", value.shared.documentation);
    issues.push(...prefixIssues(validateSdkTargetPin(value.shared.sdk), "shared"));
    issues.push(
      ...prefixIssues(validateExecutionPolicyTarget(value.shared.execution), "shared"),
    );
  }

  if (!Array.isArray(value.tasks) || value.tasks.length === 0) {
    issues.push({ field: "tasks", message: "must be a non-empty array" });
  } else {
    const seenKeys = new Set<string>();
    value.tasks.forEach((task, index) => {
      const prefix = `tasks[${index}]`;
      if (!isRecord(task)) {
        issues.push({ field: prefix, message: "must be an object" });
        return;
      }

      validateText(task.key, `${prefix}.key`, issues);
      if (typeof task.key === "string" && task.key.trim() !== "") {
        if (seenKeys.has(task.key.trim())) {
          issues.push({ field: `${prefix}.key`, message: "must be unique" });
        }
        seenKeys.add(task.key.trim());
      }
      addPinIssues(issues, `${prefix}.definition`, task.definition);
      issues.push(...prefixIssues(validateGraderTargetPin(task.grader), prefix));
    });
  }

  if (!Array.isArray(value.credentialProvisioning)) {
    issues.push({ field: "credentialProvisioning", message: "must be an array" });
  } else {
    value.credentialProvisioning.forEach((entry, index) => {
      for (const issue of validateEvaluationCredentialProvisioning(entry)) {
        issues.push({
          field: `credentialProvisioning[${index}].${issue.field}`,
          message: issue.message,
        });
      }
    });
  }

  return issues;
}

export function isEvaluationConfigurationSnapshot(
  value: unknown,
): value is EvaluationConfigurationSnapshot {
  return validateEvaluationConfigurationSnapshot(value).length === 0;
}

export function normalizeEvaluationConfigurationSnapshot(
  value: EvaluationConfigurationSnapshot,
): EvaluationConfigurationSnapshot {
  const issues = validateEvaluationConfigurationSnapshot(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid evaluation configuration snapshot: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  const scenario = value.scenario === null ? null : value.scenario.trim();

  return {
    apiId: value.apiId.trim(),
    agentIds: [...value.agentIds],
    areaIds: [...value.areaIds],
    authentication: { method: value.authentication.method },
    sandbox: { url: value.sandbox.url.trim() },
    webhook:
      value.webhook === null
        ? null
        : {
            event: value.webhook.event.trim(),
            trigger: value.webhook.trigger,
          },
    scenario: scenario === null || scenario === "" ? null : scenario,
    shared: {
      api: normalizeImmutableVersionPin(value.shared.api),
      documentation: normalizeImmutableVersionPin(value.shared.documentation),
      sdk: normalizeSdkTargetPin(value.shared.sdk),
      execution: normalizeExecutionPolicyTarget(value.shared.execution),
    },
    tasks: value.tasks.map((task) => ({
      key: task.key.trim(),
      definition: normalizeImmutableVersionPin(task.definition),
      grader: normalizeGraderTargetPin(task.grader),
    })),
    credentialProvisioning: value.credentialProvisioning.map(
      normalizeEvaluationCredentialProvisioning,
    ),
  };
}

export function serializeEvaluationConfigurationSnapshot(
  value: EvaluationConfigurationSnapshot,
): string {
  return JSON.stringify(normalizeEvaluationConfigurationSnapshot(value));
}
