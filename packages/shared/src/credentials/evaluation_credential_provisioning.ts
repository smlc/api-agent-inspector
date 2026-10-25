import { isRecord } from "../common/guards.js";
import { evaluationAuthMethods } from "../common/ids.js";
import type { EvaluationAuthMethod } from "../common/ids.js";

export const credentialProvisioningSources = [
  "provider_issued",
  "credential_broker",
  "mock",
] as const;
export type CredentialProvisioningSource =
  (typeof credentialProvisioningSources)[number];

export type CredentialInjectionTarget =
  | { kind: "environment"; name: string }
  | { kind: "file"; path: string; mode: "0600" }
  | {
      kind: "outbound_header";
      host: string;
      header: string;
      prefix?: string;
    };

export function credentialInjectionTargetKey(
  target: CredentialInjectionTarget,
): string {
  switch (target.kind) {
    case "environment":
      return `environment:${target.name}`;
    case "file":
      return `file:${target.path}`;
    case "outbound_header":
      return `outbound_header:${target.host}`;
  }
}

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

const outboundHostPattern =
  /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:[0-9]{1,5})?$/i;
const httpHeaderNamePattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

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
  } else if (value.injection.kind === "outbound_header") {
    validateCredentialText(value.injection.host, "injection.host", issues);
    if (
      typeof value.injection.host === "string" &&
      !outboundHostPattern.test(value.injection.host.trim())
    ) {
      issues.push({
        field: "injection.host",
        message: "must be a hostname without a scheme, path, or wildcard",
      });
    }
    validateCredentialText(value.injection.header, "injection.header", issues);
    if (
      typeof value.injection.header === "string" &&
      !httpHeaderNamePattern.test(value.injection.header.trim())
    ) {
      issues.push({
        field: "injection.header",
        message: "must be a valid HTTP header name",
      });
    }
    if (
      value.injection.prefix !== undefined &&
      typeof value.injection.prefix !== "string"
    ) {
      issues.push({
        field: "injection.prefix",
        message: "must be a string",
      });
    }
  } else {
    issues.push({
      field: "injection.kind",
      message: "must be environment, file, or outbound_header",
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
        : value.injection.kind === "file"
          ? { kind: "file", path: value.injection.path.trim(), mode: "0600" }
          : {
              kind: "outbound_header",
              host: value.injection.host.trim().toLowerCase(),
              header: value.injection.header.trim().toLowerCase(),
              ...(value.injection.prefix === undefined
                ? {}
                : { prefix: value.injection.prefix }),
            },
  };
}

export function serializeEvaluationCredentialProvisioning(
  value: EvaluationCredentialProvisioning,
): string {
  return JSON.stringify(normalizeEvaluationCredentialProvisioning(value));
}
