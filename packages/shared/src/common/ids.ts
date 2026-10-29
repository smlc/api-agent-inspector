export const evaluationAgentIds = ["codex", "claude-code", "opencode"] as const;
export type EvaluationAgentId = (typeof evaluationAgentIds)[number];

export const agentModelProviderIds = ["openai", "anthropic", "google"] as const;
export type AgentModelProviderId = (typeof agentModelProviderIds)[number];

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
