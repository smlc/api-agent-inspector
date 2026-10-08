import { isRecord } from "../common/guards.js";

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
