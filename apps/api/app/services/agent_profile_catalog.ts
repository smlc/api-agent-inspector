import type { AgentModelProviderId, EvaluationAgentId } from '@api-agent-inspector/shared'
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
  apiHost: string
  apiHeader: string
  apiPrefix?: string
  connectionUrl: string
}

export const agentProfileOptions: AgentProfileOption[] = [
  {
    agentId: 'codex',
    agentName: 'Codex',
    vendor: 'OpenAI',
    runnable: true,
    provider: 'openai',
    providerName: 'OpenAI',
    model: 'gpt-5',
    modelName: 'GPT-5',
    reasoningEfforts: ['low', 'medium', 'high'],
    apiHost: 'api.openai.com',
    apiHeader: 'authorization',
    apiPrefix: 'Bearer ',
    connectionUrl: 'https://api.openai.com/v1/models',
  },
  {
    agentId: 'claude-code',
    agentName: 'Claude Code',
    vendor: 'Anthropic',
    runnable: false,
    provider: 'anthropic',
    providerName: 'Anthropic',
    model: 'claude-sonnet-4-20250514',
    modelName: 'Claude Sonnet 4',
    reasoningEfforts: ['low', 'medium', 'high'],
    apiHost: 'api.anthropic.com',
    apiHeader: 'x-api-key',
    connectionUrl: 'https://api.anthropic.com/v1/models',
  },
  {
    agentId: 'opencode',
    agentName: 'OpenCode',
    vendor: 'Open source',
    runnable: false,
    provider: 'openai',
    providerName: 'OpenAI',
    model: 'gpt-5',
    modelName: 'GPT-5',
    reasoningEfforts: ['low', 'medium', 'high'],
    apiHost: 'api.openai.com',
    apiHeader: 'authorization',
    apiPrefix: 'Bearer ',
    connectionUrl: 'https://api.openai.com/v1/models',
  },
  {
    agentId: 'opencode',
    agentName: 'OpenCode',
    vendor: 'Open source',
    runnable: false,
    provider: 'anthropic',
    providerName: 'Anthropic',
    model: 'claude-sonnet-4-20250514',
    modelName: 'Claude Sonnet 4',
    reasoningEfforts: ['low', 'medium', 'high'],
    apiHost: 'api.anthropic.com',
    apiHeader: 'x-api-key',
    connectionUrl: 'https://api.anthropic.com/v1/models',
  },
  {
    agentId: 'opencode',
    agentName: 'OpenCode',
    vendor: 'Open source',
    runnable: false,
    provider: 'google',
    providerName: 'Google AI',
    model: 'gemini-2.5-pro',
    modelName: 'Gemini 2.5 Pro',
    reasoningEfforts: ['low', 'medium', 'high'],
    apiHost: 'generativelanguage.googleapis.com',
    apiHeader: 'x-goog-api-key',
    connectionUrl: 'https://generativelanguage.googleapis.com/v1beta/models',
  },
]

export function findAgentProfileOption(agentId: string, provider: string) {
  return agentProfileOptions.find(
    (option) => option.agentId === agentId && option.provider === provider
  )
}
