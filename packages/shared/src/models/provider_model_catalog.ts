import {
  agentModelProviderIds,
  evaluationAgentIds,
  type AgentModelProviderId,
  type EvaluationAgentId,
} from "../common/ids.js";
import { isRecord } from "../common/guards.js";
import {
  normalizeProviderModel,
  validateProviderModel,
  type ProviderModel,
} from "./provider_model.js";

export type ProviderModelCatalogSource = "live" | "curated" | "live-stale";

export interface ProviderModelCatalog {
  provider: AgentModelProviderId;
  providerName: string;
  agentId?: EvaluationAgentId;
  fetchedAt: string;
  source: ProviderModelCatalogSource;
  stale: boolean;
  totalAvailable: number;
  models: ProviderModel[];
  flagshipModelId: string | null;
  error?: string;
}

export interface ProviderModelCatalogValidationIssue {
  field: string;
  message: string;
}

function validateRequiredText(
  value: unknown,
  field: string,
  issues: ProviderModelCatalogValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

export function validateProviderModelCatalog(
  value: unknown,
): ProviderModelCatalogValidationIssue[] {
  if (!isRecord(value)) {
    return [{ field: "catalog", message: "must be an object" }];
  }

  const issues: ProviderModelCatalogValidationIssue[] = [];

  if (
    typeof value.provider !== "string" ||
    !agentModelProviderIds.includes(value.provider as AgentModelProviderId)
  ) {
    issues.push({ field: "provider", message: "must be a known provider" });
  }
  validateRequiredText(value.providerName, "providerName", issues);

  if (value.agentId !== undefined) {
    if (
      typeof value.agentId !== "string" ||
      !evaluationAgentIds.includes(value.agentId as EvaluationAgentId)
    ) {
      issues.push({ field: "agentId", message: "must be a known agent id" });
    }
  }

  if (
    typeof value.fetchedAt !== "string" ||
    value.fetchedAt.trim() === "" ||
    Number.isNaN(Date.parse(value.fetchedAt))
  ) {
    issues.push({ field: "fetchedAt", message: "must be an ISO-8601 date string" });
  }

  if (
    value.source !== "live" &&
    value.source !== "curated" &&
    value.source !== "live-stale"
  ) {
    issues.push({ field: "source", message: "must be live, curated, or live-stale" });
  }
  if (typeof value.stale !== "boolean") {
    issues.push({ field: "stale", message: "must be a boolean" });
  }
  if (
    typeof value.totalAvailable !== "number" ||
    !Number.isInteger(value.totalAvailable) ||
    value.totalAvailable < 0
  ) {
    issues.push({
      field: "totalAvailable",
      message: "must be a non-negative integer",
    });
  }
  if (!Array.isArray(value.models)) {
    issues.push({ field: "models", message: "must be an array" });
  } else {
    value.models.forEach((model, index) => {
      for (const issue of validateProviderModel(model)) {
        issues.push({
          field: `models[${index}].${issue.field}`,
          message: issue.message,
        });
      }
    });
  }
  if (
    value.flagshipModelId !== null &&
    (typeof value.flagshipModelId !== "string" || value.flagshipModelId.trim() === "")
  ) {
    issues.push({
      field: "flagshipModelId",
      message: "must be a non-empty string or null",
    });
  }
  if (value.error !== undefined && typeof value.error !== "string") {
    issues.push({ field: "error", message: "must be a string" });
  }

  return issues;
}

export function isProviderModelCatalog(
  value: unknown,
): value is ProviderModelCatalog {
  return validateProviderModelCatalog(value).length === 0;
}

export function normalizeProviderModelCatalog(
  value: ProviderModelCatalog,
): ProviderModelCatalog {
  const issues = validateProviderModelCatalog(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid provider model catalog: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    provider: value.provider,
    providerName: value.providerName.trim(),
    ...(value.agentId === undefined ? {} : { agentId: value.agentId }),
    fetchedAt: value.fetchedAt.trim(),
    source: value.source,
    stale: value.stale,
    totalAvailable: value.totalAvailable,
    models: value.models.map((model) => normalizeProviderModel(model)),
    flagshipModelId:
      value.flagshipModelId === null ? null : value.flagshipModelId.trim(),
    ...(value.error === undefined ? {} : { error: value.error }),
  };
}

export function serializeProviderModelCatalog(
  value: ProviderModelCatalog,
): string {
  return JSON.stringify(normalizeProviderModelCatalog(value));
}

export type ProviderModelCatalogByProvider = Record<
  AgentModelProviderId,
  ProviderModelCatalog
>;
