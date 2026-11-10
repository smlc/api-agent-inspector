import {
  agentModelProviderIds,
  evaluationAgentIds,
  type AgentModelProviderId,
  type EvaluationAgentId,
} from "../common/ids.js";
import { isRecord } from "../common/guards.js";
import { validateProviderModel, type ProviderModel } from "./provider_model.js";

export const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

export const catalogRankKeys = ["flagship", "recency"] as const;
export type CatalogRankKey = (typeof catalogRankKeys)[number];

export interface FlagshipHints {
  includePrefixes: string[];
  includeExact: string[];
  excludeSubstrings: string[];
  excludeExact: string[];
  flagshipFamilies: string[];
  balancedFamilies: string[];
  rankBy: CatalogRankKey;
}

export interface ProviderCatalogConfig {
  provider: AgentModelProviderId;
  openRouterAuthor: string;
  providerName: string;
  defaultReasoningEfforts: string[];
  hints: FlagshipHints;
  curatedModels: ProviderModel[];
  supportedAgents: EvaluationAgentId[];
}

export interface ProviderCatalogConfigValidationIssue {
  field: string;
  message: string;
}

function validateStringArray(
  value: unknown,
  field: string,
  issues: ProviderCatalogConfigValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push({ field, message: "must be an array" });
    return;
  }
  value.forEach((entry, index) => {
    if (typeof entry !== "string" || entry.trim() === "") {
      issues.push({
        field: `${field}[${index}]`,
        message: "must be a non-empty string",
      });
    }
  });
}

export function validateProviderCatalogConfig(
  value: unknown,
): ProviderCatalogConfigValidationIssue[] {
  if (!isRecord(value)) {
    return [{ field: "config", message: "must be an object" }];
  }
  const issues: ProviderCatalogConfigValidationIssue[] = [];
  if (
    typeof value.provider !== "string" ||
    !agentModelProviderIds.includes(value.provider as AgentModelProviderId)
  ) {
    issues.push({ field: "provider", message: "must be a known provider" });
  }
  if (typeof value.openRouterAuthor !== "string" || value.openRouterAuthor.trim() === "") {
    issues.push({ field: "openRouterAuthor", message: "must be a non-empty string" });
  }
  if (typeof value.providerName !== "string" || value.providerName.trim() === "") {
    issues.push({ field: "providerName", message: "must be a non-empty string" });
  }
  validateStringArray(value.defaultReasoningEfforts, "defaultReasoningEfforts", issues);
  if (!isRecord(value.hints)) {
    issues.push({ field: "hints", message: "must be an object" });
  } else {
    validateStringArray(value.hints.includePrefixes, "hints.includePrefixes", issues);
    validateStringArray(value.hints.includeExact, "hints.includeExact", issues);
    validateStringArray(value.hints.excludeSubstrings, "hints.excludeSubstrings", issues);
    validateStringArray(value.hints.excludeExact, "hints.excludeExact", issues);
    validateStringArray(value.hints.flagshipFamilies, "hints.flagshipFamilies", issues);
    validateStringArray(value.hints.balancedFamilies, "hints.balancedFamilies", issues);
    if (!catalogRankKeys.includes(value.hints.rankBy as CatalogRankKey)) {
      issues.push({ field: "hints.rankBy", message: "must be a known rank key" });
    }
  }
  if (!Array.isArray(value.curatedModels) || value.curatedModels.length === 0) {
    issues.push({ field: "curatedModels", message: "must be a non-empty array" });
  } else {
    value.curatedModels.forEach((model, index) => {
      for (const issue of validateProviderModel(model)) {
        issues.push({
          field: `curatedModels[${index}].${issue.field}`,
          message: issue.message,
        });
      }
    });
  }
  if (!Array.isArray(value.supportedAgents)) {
    issues.push({ field: "supportedAgents", message: "must be an array" });
  } else {
    value.supportedAgents.forEach((agent, index) => {
      if (
        typeof agent !== "string" ||
        !evaluationAgentIds.includes(agent as EvaluationAgentId)
      ) {
        issues.push({
          field: `supportedAgents[${index}]`,
          message: "must be a known agent id",
        });
      }
    });
  }
  return issues;
}

export function isProviderCatalogConfig(
  value: unknown,
): value is ProviderCatalogConfig {
  return validateProviderCatalogConfig(value).length === 0;
}

function curatedModel(
  input: Omit<ProviderModel, "source"> & Partial<Pick<ProviderModel, "source">>,
): ProviderModel {
  return { ...input, source: "curated" };
}

export const PROVIDER_OPENROUTER_AUTHOR = {
  openai: "openai",
  anthropic: "anthropic",
  google: "google",
} as const satisfies Record<AgentModelProviderId, string>;

const openaiCurated: ProviderModel[] = [
  curatedModel({
    id: "gpt-6.1-terra",
    displayName: "GPT-6.1 Terra",
    family: "gpt-6.1-terra",
    tier: "flagship",
    status: "current",
    createdAt: "2026-10-26T00:00:00.000Z",
    ownedBy: "openai",
    contextWindow: 1050000,
    shutdownDate: null,
    compatibleHarnesses: ["codex", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low", "none"],
    badges: ["flagship", "latest", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 0,
  }),
  curatedModel({
    id: "gpt-5.3-codex",
    displayName: "GPT-5.3-Codex",
    family: "gpt-5.3-codex",
    tier: "codex",
    status: "current",
    createdAt: "2026-02-24T00:00:00.000Z",
    ownedBy: "openai",
    contextWindow: 400000,
    shutdownDate: null,
    compatibleHarnesses: ["codex", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["xhigh", "high", "medium", "low", "none"],
    badges: ["flagship", "codex", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 1,
  }),
  curatedModel({
    id: "gpt-5.2-codex",
    displayName: "GPT-5.2-Codex",
    family: "gpt-5.2-codex",
    tier: "codex",
    status: "current",
    createdAt: "2026-01-14T00:00:00.000Z",
    ownedBy: "openai",
    contextWindow: 400000,
    shutdownDate: null,
    compatibleHarnesses: ["codex", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["xhigh", "high", "medium", "low"],
    badges: ["flagship", "codex", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 2,
  }),
  curatedModel({
    id: "gpt-5.1-codex-max",
    displayName: "GPT-5.1-Codex Max",
    family: "gpt-5.1-codex-max",
    tier: "codex",
    status: "current",
    createdAt: "2025-12-04T00:00:00.000Z",
    ownedBy: "openai",
    contextWindow: 400000,
    shutdownDate: null,
    compatibleHarnesses: ["codex", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["flagship", "codex", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 3,
  }),
  curatedModel({
    id: "gpt-5.1-codex",
    displayName: "GPT-5.1-Codex",
    family: "gpt-5.1-codex",
    tier: "codex",
    status: "current",
    createdAt: "2025-11-13T00:00:00.000Z",
    ownedBy: "openai",
    contextWindow: 400000,
    shutdownDate: null,
    compatibleHarnesses: ["codex", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["flagship", "codex", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 4,
  }),
  curatedModel({
    id: "gpt-5.1-codex-mini",
    displayName: "GPT-5.1-Codex Mini",
    family: "gpt-5.1-codex-mini",
    tier: "mini",
    status: "current",
    createdAt: "2025-11-13T00:00:00.000Z",
    ownedBy: "openai",
    contextWindow: 400000,
    shutdownDate: null,
    compatibleHarnesses: ["codex", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["codex", "reasoning"],
    isLatestInFamily: true,
    isFlagship: false,
    rank: 5,
  }),
];

const anthropicCurated: ProviderModel[] = [
  curatedModel({
    id: "claude-opus-5.5",
    displayName: "Claude Opus 5.5",
    family: "claude-opus-5.5",
    tier: "flagship",
    status: "current",
    createdAt: "2026-09-22T00:00:00.000Z",
    ownedBy: "anthropic",
    contextWindow: 1000000,
    shutdownDate: null,
    compatibleHarnesses: ["claude-code", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low"],
    badges: ["flagship", "latest", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 0,
  }),
  curatedModel({
    id: "claude-sonnet-5.5",
    displayName: "Claude Sonnet 5.5",
    family: "claude-sonnet-5.5",
    tier: "flagship",
    status: "current",
    createdAt: "2026-09-28T00:00:00.000Z",
    ownedBy: "anthropic",
    contextWindow: 1000000,
    shutdownDate: null,
    compatibleHarnesses: ["claude-code", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low"],
    badges: ["flagship", "latest", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 1,
  }),
  curatedModel({
    id: "claude-fable-5.1",
    displayName: "Claude Fable 5.1",
    family: "claude-fable-5.1",
    tier: "flagship",
    status: "current",
    createdAt: "2026-09-01T00:00:00.000Z",
    ownedBy: "anthropic",
    contextWindow: 1000000,
    shutdownDate: null,
    compatibleHarnesses: ["claude-code", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low"],
    badges: ["flagship", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 2,
  }),
  curatedModel({
    id: "claude-opus-5",
    displayName: "Claude Opus 5",
    family: "claude-opus-5",
    tier: "flagship",
    status: "current",
    createdAt: "2026-07-24T00:00:00.000Z",
    ownedBy: "anthropic",
    contextWindow: 1000000,
    shutdownDate: null,
    compatibleHarnesses: ["claude-code", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low"],
    badges: ["flagship", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 3,
  }),
  curatedModel({
    id: "claude-sonnet-5",
    displayName: "Claude Sonnet 5",
    family: "claude-sonnet-5",
    tier: "flagship",
    status: "current",
    createdAt: "2026-06-30T00:00:00.000Z",
    ownedBy: "anthropic",
    contextWindow: 1000000,
    shutdownDate: null,
    compatibleHarnesses: ["claude-code", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low"],
    badges: ["flagship", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 4,
  }),
  curatedModel({
    id: "claude-haiku-5.5",
    displayName: "Claude Haiku 5.5",
    family: "claude-haiku-5.5",
    tier: "balanced",
    status: "current",
    createdAt: "2026-10-07T00:00:00.000Z",
    ownedBy: "anthropic",
    contextWindow: 1000000,
    shutdownDate: null,
    compatibleHarnesses: ["claude-code", "opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["max", "xhigh", "high", "medium", "low", "none"],
    badges: ["reasoning"],
    isLatestInFamily: true,
    isFlagship: false,
    rank: 5,
  }),
];

const googleCurated: ProviderModel[] = [
  curatedModel({
    id: "gemini-4-argon",
    displayName: "Gemini 4 Argon",
    family: "gemini-4-argon",
    tier: "flagship",
    status: "current",
    createdAt: "2026-10-13T00:00:00.000Z",
    ownedBy: "google",
    contextWindow: 1048576,
    shutdownDate: null,
    compatibleHarnesses: ["opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["flagship", "latest", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 0,
  }),
  curatedModel({
    id: "gemini-3.1-pro-preview",
    displayName: "Gemini 3.1 Pro Preview",
    family: "gemini-3.1-pro-preview",
    tier: "flagship",
    status: "preview",
    createdAt: "2026-02-19T00:00:00.000Z",
    ownedBy: "google",
    contextWindow: 1048576,
    shutdownDate: null,
    compatibleHarnesses: ["opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["flagship", "reasoning"],
    isLatestInFamily: true,
    isFlagship: true,
    rank: 1,
  }),
  curatedModel({
    id: "gemini-3.8-flash",
    displayName: "Gemini 3.8 Flash",
    family: "gemini-3.8-flash",
    tier: "balanced",
    status: "current",
    createdAt: "2026-09-02T00:00:00.000Z",
    ownedBy: "google",
    contextWindow: 1048576,
    shutdownDate: null,
    compatibleHarnesses: ["opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["reasoning"],
    isLatestInFamily: true,
    isFlagship: false,
    rank: 2,
  }),
  curatedModel({
    id: "gemini-3.7-flash",
    displayName: "Gemini 3.7 Flash",
    family: "gemini-3.7-flash",
    tier: "balanced",
    status: "current",
    createdAt: "2026-08-13T00:00:00.000Z",
    ownedBy: "google",
    contextWindow: 1048576,
    shutdownDate: null,
    compatibleHarnesses: ["opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["reasoning"],
    isLatestInFamily: true,
    isFlagship: false,
    rank: 3,
  }),
  curatedModel({
    id: "gemini-3.6-flash",
    displayName: "Gemini 3.6 Flash",
    family: "gemini-3.6-flash",
    tier: "balanced",
    status: "current",
    createdAt: "2026-07-21T00:00:00.000Z",
    ownedBy: "google",
    contextWindow: 1048576,
    shutdownDate: null,
    compatibleHarnesses: ["opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["reasoning"],
    isLatestInFamily: true,
    isFlagship: false,
    rank: 4,
  }),
  curatedModel({
    id: "gemini-3.5-flash",
    displayName: "Gemini 3.5 Flash",
    family: "gemini-3.5-flash",
    tier: "balanced",
    status: "current",
    createdAt: "2026-05-19T00:00:00.000Z",
    ownedBy: "google",
    contextWindow: 1048576,
    shutdownDate: null,
    compatibleHarnesses: ["opencode"],
    supportsReasoningEffort: true,
    reasoningEfforts: ["high", "medium", "low"],
    badges: ["reasoning"],
    isLatestInFamily: true,
    isFlagship: false,
    rank: 5,
  }),
];

export const PROVIDER_CATALOG_CONFIGS: Record<
  AgentModelProviderId,
  ProviderCatalogConfig
> = {
  openai: {
    provider: "openai",
    openRouterAuthor: "openai",
    providerName: "OpenAI",
    defaultReasoningEfforts: ["low", "medium", "high"],
    hints: {
      includePrefixes: ["gpt-", "o1", "o3", "o4"],
      includeExact: [],
      excludeSubstrings: [
        "embedding",
        "audio",
        "image",
        "tts",
        "whisper",
        "realtime",
        "oss-",
      ],
      excludeExact: ["gpt-chat-latest"],
      flagshipFamilies: ["gpt-6", "gpt-5"],
      balancedFamilies: [],
      rankBy: "recency",
    },
    curatedModels: openaiCurated,
    supportedAgents: ["codex", "opencode"],
  },
  anthropic: {
    provider: "anthropic",
    openRouterAuthor: "anthropic",
    providerName: "Anthropic",
    defaultReasoningEfforts: ["low", "medium", "high"],
    hints: {
      includePrefixes: ["claude-"],
      includeExact: [],
      excludeSubstrings: ["image"],
      excludeExact: [],
      flagshipFamilies: ["opus", "sonnet", "fable"],
      balancedFamilies: ["haiku"],
      rankBy: "flagship",
    },
    curatedModels: anthropicCurated,
    supportedAgents: ["claude-code", "opencode"],
  },
  google: {
    provider: "google",
    openRouterAuthor: "google",
    providerName: "Google AI",
    defaultReasoningEfforts: ["low", "medium", "high"],
    hints: {
      includePrefixes: ["gemini-"],
      includeExact: [],
      excludeSubstrings: ["image", "gemma", "lyria", "omni", "nano-banana", "video"],
      excludeExact: [],
      flagshipFamilies: ["argon", "pro"],
      balancedFamilies: ["flash"],
      rankBy: "flagship",
    },
    curatedModels: googleCurated,
    supportedAgents: ["opencode"],
  },
};

// Static guard so curated fallbacks can never ship invalid contracts.
for (const provider of agentModelProviderIds) {
  const issues = validateProviderCatalogConfig(PROVIDER_CATALOG_CONFIGS[provider]);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid provider catalog config for ${provider}: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }
}

export function normalizeProviderCatalogConfig(
  value: ProviderCatalogConfig,
): ProviderCatalogConfig {
  const issues = validateProviderCatalogConfig(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid provider catalog config: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }
  return value;
}

export function serializeProviderCatalogConfig(value: ProviderCatalogConfig): string {
  return JSON.stringify(normalizeProviderCatalogConfig(value));
}
