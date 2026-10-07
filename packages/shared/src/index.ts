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

export {
  redactEnvironmentVariables,
  redactError,
  redactEvidenceValue,
  redactSecretText,
} from "./redaction.js";
export type { RedactedError, SecretRedactionOptions } from "./redaction.js";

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

export interface TaskExpectedOutcome {
  id: string;
  description: string;
  evidenceKind: string;
}

export interface EvaluationTaskDefinition {
  target: TaskTargetPin;
  instructionsTemplate: string;
  setupCommands: string[];
  testCommands: string[];
  expectedOutcomes: TaskExpectedOutcome[];
  fixturePaths: string[];
  graderIds: string[];
}

export interface TaskDefinitionValidationIssue {
  field: string;
  message: string;
}

const secretPlaceholder = /\{\{[^}]*?(api[_-]?key|credential|password|secret|token)[^}]*?\}\}/i;

function validateTaskText(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validateTaskCommands(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push({ field, message: "must be an array" });
    return;
  }

  value.forEach((command, index) => {
    validateTaskText(command, `${field}[${index}]`, issues);
  });
}

function validateRelativeTaskPath(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  validateTaskText(value, field, issues);
  if (
    typeof value === "string" &&
    (value.trim().startsWith("/") || value.includes(".."))
  ) {
    issues.push({ field, message: "must be a relative path without parent traversal" });
  }
}

export function validateEvaluationTaskDefinition(
  value: unknown,
): TaskDefinitionValidationIssue[] {
  const issues: TaskDefinitionValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "task", message: "must be an object" }];
  }

  if (!isRecord(value.target)) {
    issues.push({ field: "target", message: "must be an object" });
  } else {
    validateTaskText(value.target.key, "target.key", issues);
    for (const issue of validateImmutableVersionPin(value.target.definition)) {
      issues.push({
        field: `target.definition.${issue.field}`,
        message: issue.message,
      });
    }
  }

  validateTaskText(value.instructionsTemplate, "instructionsTemplate", issues);
  if (
    typeof value.instructionsTemplate === "string" &&
    secretPlaceholder.test(value.instructionsTemplate)
  ) {
    issues.push({
      field: "instructionsTemplate",
      message: "must not contain secret placeholders",
    });
  }

  validateTaskCommands(value.setupCommands, "setupCommands", issues);
  validateTaskCommands(value.testCommands, "testCommands", issues);

  if (!Array.isArray(value.expectedOutcomes) || value.expectedOutcomes.length === 0) {
    issues.push({
      field: "expectedOutcomes",
      message: "must be a non-empty array",
    });
  } else {
    value.expectedOutcomes.forEach((outcome, index) => {
      if (!isRecord(outcome)) {
        issues.push({
          field: `expectedOutcomes[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateTaskText(outcome.id, `expectedOutcomes[${index}].id`, issues);
      validateTaskText(
        outcome.description,
        `expectedOutcomes[${index}].description`,
        issues,
      );
      validateTaskText(
        outcome.evidenceKind,
        `expectedOutcomes[${index}].evidenceKind`,
        issues,
      );
    });
  }

  if (!Array.isArray(value.fixturePaths)) {
    issues.push({ field: "fixturePaths", message: "must be an array" });
  } else {
    value.fixturePaths.forEach((path, index) => {
      validateRelativeTaskPath(path, `fixturePaths[${index}]`, issues);
    });
  }

  if (!Array.isArray(value.graderIds) || value.graderIds.length === 0) {
    issues.push({ field: "graderIds", message: "must be a non-empty array" });
  } else {
    value.graderIds.forEach((graderId, index) => {
      validateTaskText(graderId, `graderIds[${index}]`, issues);
    });
  }

  return issues;
}

export function isEvaluationTaskDefinition(
  value: unknown,
): value is EvaluationTaskDefinition {
  return validateEvaluationTaskDefinition(value).length === 0;
}

export function normalizeEvaluationTaskDefinition(
  value: EvaluationTaskDefinition,
): EvaluationTaskDefinition {
  const issues = validateEvaluationTaskDefinition(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid evaluation task definition: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    target: {
      key: value.target.key.trim(),
      definition: normalizeImmutableVersionPin(value.target.definition),
    },
    instructionsTemplate: value.instructionsTemplate.trim(),
    setupCommands: value.setupCommands.map((command) => command.trim()),
    testCommands: value.testCommands.map((command) => command.trim()),
    expectedOutcomes: value.expectedOutcomes.map((outcome) => ({
      id: outcome.id.trim(),
      description: outcome.description.trim(),
      evidenceKind: outcome.evidenceKind.trim(),
    })),
    fixturePaths: [...value.fixturePaths].map((path) => path.trim()).sort(),
    graderIds: [...value.graderIds].map((graderId) => graderId.trim()).sort(),
  };
}

export function serializeEvaluationTaskDefinition(
  value: EvaluationTaskDefinition,
): string {
  return JSON.stringify(normalizeEvaluationTaskDefinition(value));
}

export const credentialProvisioningSources = [
  "provider_issued",
  "credential_broker",
  "mock",
] as const;
export type CredentialProvisioningSource =
  (typeof credentialProvisioningSources)[number];

export type CredentialInjectionTarget =
  | { kind: "environment"; name: string }
  | { kind: "file"; path: string; mode: "0600" };

export interface EvaluationCredentialProvisioning {
  authMethod: EvaluationAuthMethod;
  source: CredentialProvisioningSource;
  credentialRef: string;
  scope: {
    tenantId: string;
    evaluationId: string;
    runId: string;
  };
  lifetime: {
    issuedAt: string;
    expiresAt: string;
  };
  revocation: {
    revocable: boolean;
    revocationRef?: string;
  };
  audit: {
    auditId: string;
  };
  injection: CredentialInjectionTarget;
}

export interface CredentialProvisioningValidationIssue {
  field: string;
  message: string;
}

const forbiddenCredentialKeys = /^(accessToken|apiKey|api_key|password|refreshToken|secret|token|value)$/i;

function findForbiddenCredentialKeys(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      findForbiddenCredentialKeys(item, `${path}[${index}]`),
    );
  }
  if (!isRecord(value)) {
    return [];
  }

  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = path === "" ? key : `${path}.${key}`;
    return forbiddenCredentialKeys.test(key)
      ? [childPath]
      : findForbiddenCredentialKeys(child, childPath);
  });
}

function validateCredentialText(
  value: unknown,
  field: string,
  issues: CredentialProvisioningValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validateIsoTimestamp(
  value: unknown,
  field: string,
  issues: CredentialProvisioningValidationIssue[],
) {
  validateCredentialText(value, field, issues);
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return;
  }
  if (typeof value === "string" && value.trim() !== "") {
    issues.push({ field, message: "must be a valid ISO timestamp" });
  }
}

export function validateEvaluationCredentialProvisioning(
  value: unknown,
): CredentialProvisioningValidationIssue[] {
  const issues: CredentialProvisioningValidationIssue[] = [];

  for (const path of findForbiddenCredentialKeys(value)) {
    issues.push({ field: path, message: "raw credential material is not allowed" });
  }

  if (!isRecord(value)) {
    return [{ field: "credential", message: "must be an object" }, ...issues];
  }

  if (!evaluationAuthMethods.includes(value.authMethod as EvaluationAuthMethod)) {
    issues.push({ field: "authMethod", message: "must be a supported auth method" });
  }
  if (!credentialProvisioningSources.includes(
    value.source as CredentialProvisioningSource,
  )) {
    issues.push({ field: "source", message: "must be a supported provisioning source" });
  }
  validateCredentialText(value.credentialRef, "credentialRef", issues);

  if (!isRecord(value.scope)) {
    issues.push({ field: "scope", message: "must be an object" });
  } else {
    validateCredentialText(value.scope.tenantId, "scope.tenantId", issues);
    validateCredentialText(value.scope.evaluationId, "scope.evaluationId", issues);
    validateCredentialText(value.scope.runId, "scope.runId", issues);
  }

  if (!isRecord(value.lifetime)) {
    issues.push({ field: "lifetime", message: "must be an object" });
  } else {
    validateIsoTimestamp(value.lifetime.issuedAt, "lifetime.issuedAt", issues);
    validateIsoTimestamp(value.lifetime.expiresAt, "lifetime.expiresAt", issues);
    if (
      typeof value.lifetime.issuedAt === "string" &&
      typeof value.lifetime.expiresAt === "string" &&
      !Number.isNaN(Date.parse(value.lifetime.issuedAt)) &&
      !Number.isNaN(Date.parse(value.lifetime.expiresAt)) &&
      Date.parse(value.lifetime.expiresAt) <= Date.parse(value.lifetime.issuedAt)
    ) {
      issues.push({
        field: "lifetime.expiresAt",
        message: "must be later than issuedAt",
      });
    }
  }

  if (!isRecord(value.revocation)) {
    issues.push({ field: "revocation", message: "must be an object" });
  } else {
    if (typeof value.revocation.revocable !== "boolean") {
      issues.push({ field: "revocation.revocable", message: "must be a boolean" });
    }
    if (value.revocation.revocable === true) {
      validateCredentialText(value.revocation.revocationRef, "revocation.revocationRef", issues);
    }
  }

  if (!isRecord(value.audit)) {
    issues.push({ field: "audit", message: "must be an object" });
  } else {
    validateCredentialText(value.audit.auditId, "audit.auditId", issues);
  }

  if (!isRecord(value.injection)) {
    issues.push({ field: "injection", message: "must be an object" });
  } else if (value.injection.kind === "environment") {
    validateCredentialText(value.injection.name, "injection.name", issues);
    if (
      typeof value.injection.name === "string" &&
      !/^[A-Z][A-Z0-9_]*$/.test(value.injection.name.trim())
    ) {
      issues.push({
        field: "injection.name",
        message: "must be an uppercase environment variable name",
      });
    }
  } else if (value.injection.kind === "file") {
    validateCredentialText(value.injection.path, "injection.path", issues);
    if (
      typeof value.injection.path === "string" &&
      (!value.injection.path.trim().startsWith("/") ||
        value.injection.path.includes(".."))
    ) {
      issues.push({
        field: "injection.path",
        message: "must be an absolute path without parent traversal",
      });
    }
    if (value.injection.mode !== "0600") {
      issues.push({ field: "injection.mode", message: "must be 0600" });
    }
  } else {
    issues.push({
      field: "injection.kind",
      message: "must be environment or file",
    });
  }

  return issues;
}

export function isEvaluationCredentialProvisioning(
  value: unknown,
): value is EvaluationCredentialProvisioning {
  return validateEvaluationCredentialProvisioning(value).length === 0;
}

export function normalizeEvaluationCredentialProvisioning(
  value: EvaluationCredentialProvisioning,
): EvaluationCredentialProvisioning {
  const issues = validateEvaluationCredentialProvisioning(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid credential provisioning: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    authMethod: value.authMethod,
    source: value.source,
    credentialRef: value.credentialRef.trim(),
    scope: {
      tenantId: value.scope.tenantId.trim(),
      evaluationId: value.scope.evaluationId.trim(),
      runId: value.scope.runId.trim(),
    },
    lifetime: {
      issuedAt: new Date(value.lifetime.issuedAt).toISOString(),
      expiresAt: new Date(value.lifetime.expiresAt).toISOString(),
    },
    revocation: {
      revocable: value.revocation.revocable,
      ...(value.revocation.revocationRef === undefined
        ? {}
        : { revocationRef: value.revocation.revocationRef.trim() }),
    },
    audit: { auditId: value.audit.auditId.trim() },
    injection:
      value.injection.kind === "environment"
        ? { kind: "environment", name: value.injection.name.trim() }
        : {
            kind: "file",
            path: value.injection.path.trim(),
            mode: "0600",
          },
  };
}

export function serializeEvaluationCredentialProvisioning(
  value: EvaluationCredentialProvisioning,
): string {
  return JSON.stringify(normalizeEvaluationCredentialProvisioning(value));
}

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
