import type {
  AgentModelProviderId,
  EvaluationAgentId,
  EvaluationAuthMethod,
} from '@api-agent-inspector/shared'
import type { JSONDataTypes } from '@adonisjs/core/types/transformers'

export interface AgentProfileOption extends Record<string, JSONDataTypes> {
  agentId: EvaluationAgentId
  agentName: string
  vendor: string
  runnable: boolean
  provider: AgentModelProviderId
  providerName: string
  model: string
  modelName: string
  reasoningEfforts: string[]
  authMethod: EvaluationAuthMethod
  apiHost: string
  apiHeader: string
  apiPrefix?: string
  connectionUrl: string
}

interface ModelProvider {
  providerName: string
  model: string
  modelName: string
  reasoningEfforts: string[]
  authMethod: EvaluationAuthMethod
  apiHost: string
  apiHeader: string
  apiPrefix?: string
  connectionUrl: string
}

const modelProviders: Record<AgentModelProviderId, ModelProvider> = {
  openai: {
    providerName: 'OpenAI',
    model: 'gpt-5',
    modelName: 'GPT-5',
    reasoningEfforts: ['low', 'medium', 'high'],
    authMethod: 'bearer_token',
    apiHost: 'api.openai.com',
    apiHeader: 'authorization',
    apiPrefix: 'Bearer ',
    connectionUrl: 'https://api.openai.com/v1/models',
  },
  anthropic: {
    providerName: 'Anthropic',
    model: 'claude-sonnet-4-20250514',
    modelName: 'Claude Sonnet 4',
    reasoningEfforts: ['low', 'medium', 'high'],
    authMethod: 'api_key',
    apiHost: 'api.anthropic.com',
    apiHeader: 'x-api-key',
    connectionUrl: 'https://api.anthropic.com/v1/models',
  },
  google: {
    providerName: 'Google AI',
    model: 'gemini-2.5-pro',
    modelName: 'Gemini 2.5 Pro',
    reasoningEfforts: ['low', 'medium', 'high'],
    authMethod: 'api_key',
    apiHost: 'generativelanguage.googleapis.com',
    apiHeader: 'x-goog-api-key',
    connectionUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
  },
}

const harnesses: {
  agentId: EvaluationAgentId
  agentName: string
  vendor: string
  runnable: boolean
  providers: AgentModelProviderId[]
}[] = [
  {
    agentId: 'codex',
    agentName: 'Codex',
    vendor: 'OpenAI',
    runnable: true,
    providers: ['openai'],
  },
  {
    agentId: 'claude-code',
    agentName: 'Claude Code',
    vendor: 'Anthropic',
    runnable: false,
    providers: ['anthropic'],
  },
  {
    agentId: 'opencode',
    agentName: 'OpenCode',
    vendor: 'Open source',
    runnable: false,
    providers: ['openai', 'anthropic', 'google'],
  },
]

export const agentProfileOptions: AgentProfileOption[] = harnesses.flatMap(
  ({ providers, ...harness }) =>
    providers.map((provider) => ({ ...harness, provider, ...modelProviders[provider] }))
)

export function findAgentProfileOption(agentId: string, provider: string) {
  return agentProfileOptions.find(
    (option) => option.agentId === agentId && option.provider === provider
  )
}

export function isRunnableHarness(agentId: string) {
  return agentProfileOptions.some((option) => option.agentId === agentId && option.runnable)
}
