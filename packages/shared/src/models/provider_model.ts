import { isRecord } from "../common/guards.js";
import {
  evaluationAgentIds,
  type EvaluationAgentId,
} from "../common/ids.js";

export type ModelTier = "flagship" | "balanced" | "mini" | "codex" | "standard";
export type ModelStatus = "current" | "preview" | "deprecated" | "retired";
export type ModelBadge = "flagship" | "latest" | "codex" | "reasoning" | "new";
export type ProviderModelSource = "live" | "curated";

export interface ProviderModel {
  id: string;
  displayName: string;
  family: string;
  tier: ModelTier;
  status: ModelStatus;
  createdAt: string | null;
  ownedBy: string | null;
  contextWindow: number | null;
  shutdownDate: string | null;
  compatibleHarnesses: EvaluationAgentId[];
  supportsReasoningEffort: boolean;
  reasoningEfforts: string[];
  badges: ModelBadge[];
  isLatestInFamily: boolean;
  isFlagship: boolean;
  rank: number | null;
  source: ProviderModelSource;
}

export interface ProviderModelValidationIssue {
  field: string;
  message: string;
}

const modelTiers: readonly ModelTier[] = [
  "flagship",
  "balanced",
  "mini",
  "codex",
  "standard",
];
const modelStatuses: readonly ModelStatus[] = [
  "current",
  "preview",
  "deprecated",
  "retired",
];
const modelBadges: readonly ModelBadge[] = [
  "flagship",
  "latest",
  "codex",
  "reasoning",
  "new",
];
const providerModelSources: readonly ProviderModelSource[] = ["live", "curated"];

function validateRequiredText(
  value: unknown,
  field: string,
  issues: ProviderModelValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validateNullableText(
  value: unknown,
  field: string,
  issues: ProviderModelValidationIssue[],
) {
  if (value !== null && (typeof value !== "string" || value.trim() === "")) {
    issues.push({ field, message: "must be a non-empty string or null" });
  } else if (typeof value === "string") {
    const time = Date.parse(value);
    if (Number.isNaN(time)) {
      issues.push({ field, message: "must be an ISO-8601 date string or null" });
    }
  }
}

export function validateProviderModel(
  value: unknown,
): ProviderModelValidationIssue[] {
  if (!isRecord(value)) {
    return [{ field: "model", message: "must be an object" }];
  }

  const issues: ProviderModelValidationIssue[] = [];

  validateRequiredText(value.id, "id", issues);
  validateRequiredText(value.displayName, "displayName", issues);
  validateRequiredText(value.family, "family", issues);

  if (typeof value.tier !== "string" || !modelTiers.includes(value.tier as ModelTier)) {
    issues.push({ field: "tier", message: "must be a known model tier" });
  }
  if (
    typeof value.status !== "string" ||
    !modelStatuses.includes(value.status as ModelStatus)
  ) {
    issues.push({ field: "status", message: "must be a known model status" });
  }

  validateNullableText(value.createdAt, "createdAt", issues);
  if (value.ownedBy !== null && (typeof value.ownedBy !== "string" || value.ownedBy.trim() === "")) {
    issues.push({ field: "ownedBy", message: "must be a non-empty string or null" });
  }
  validateNullableText(value.shutdownDate, "shutdownDate", issues);

  if (
    value.contextWindow !== null &&
    (typeof value.contextWindow !== "number" ||
      !Number.isFinite(value.contextWindow) ||
      value.contextWindow <= 0)
  ) {
    issues.push({
      field: "contextWindow",
      message: "must be a positive number or null",
    });
  }

  if (!Array.isArray(value.compatibleHarnesses)) {
    issues.push({ field: "compatibleHarnesses", message: "must be an array" });
  } else {
    value.compatibleHarnesses.forEach((harness, index) => {
      if (
        typeof harness !== "string" ||
        !evaluationAgentIds.includes(harness as EvaluationAgentId)
      ) {
        issues.push({
          field: `compatibleHarnesses[${index}]`,
          message: "must be a known agent id",
        });
      }
    });
  }

  if (typeof value.supportsReasoningEffort !== "boolean") {
    issues.push({
      field: "supportsReasoningEffort",
      message: "must be a boolean",
    });
  }

  if (!Array.isArray(value.reasoningEfforts)) {
    issues.push({ field: "reasoningEfforts", message: "must be an array" });
  } else {
    value.reasoningEfforts.forEach((effort, index) => {
      if (typeof effort !== "string" || effort.trim() === "") {
        issues.push({
          field: `reasoningEfforts[${index}]`,
          message: "must be a non-empty string",
        });
      }
    });
  }

  if (!Array.isArray(value.badges)) {
    issues.push({ field: "badges", message: "must be an array" });
  } else {
    value.badges.forEach((badge, index) => {
      if (typeof badge !== "string" || !modelBadges.includes(badge as ModelBadge)) {
        issues.push({
          field: `badges[${index}]`,
          message: "must be a known model badge",
        });
      }
    });
  }

  if (typeof value.isLatestInFamily !== "boolean") {
    issues.push({ field: "isLatestInFamily", message: "must be a boolean" });
  }
  if (typeof value.isFlagship !== "boolean") {
    issues.push({ field: "isFlagship", message: "must be a boolean" });
  }

  if (
    value.rank !== null &&
    (typeof value.rank !== "number" ||
      !Number.isInteger(value.rank) ||
      value.rank < 0)
  ) {
    issues.push({ field: "rank", message: "must be a non-negative integer or null" });
  }

  if (
    typeof value.source !== "string" ||
    !providerModelSources.includes(value.source as ProviderModelSource)
  ) {
    issues.push({ field: "source", message: "must be live or curated" });
  }

  return issues;
}

export function isProviderModel(value: unknown): value is ProviderModel {
  return validateProviderModel(value).length === 0;
}

export function normalizeProviderModel(value: ProviderModel): ProviderModel {
  const issues = validateProviderModel(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid provider model: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    id: value.id.trim(),
    displayName: value.displayName.trim(),
    family: value.family.trim(),
    tier: value.tier,
    status: value.status,
    createdAt: value.createdAt === null ? null : value.createdAt.trim(),
    ownedBy: value.ownedBy === null ? null : value.ownedBy.trim(),
    contextWindow: value.contextWindow,
    shutdownDate: value.shutdownDate === null ? null : value.shutdownDate.trim(),
    compatibleHarnesses: [...new Set(value.compatibleHarnesses)],
    supportsReasoningEffort: value.supportsReasoningEffort,
    reasoningEfforts: [...new Set(value.reasoningEfforts.map((effort) => effort.trim()))],
    badges: [...new Set(value.badges)],
    isLatestInFamily: value.isLatestInFamily,
    isFlagship: value.isFlagship,
    rank: value.rank,
    source: value.source,
  };
}

export function serializeProviderModel(value: ProviderModel): string {
  return JSON.stringify(normalizeProviderModel(value));
}
