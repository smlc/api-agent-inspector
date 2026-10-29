import type { JSONDataTypes } from '@adonisjs/core/types/transformers'

export type AgentProfileView = Record<string, JSONDataTypes> & {
  id: string
  name: string
  agentId: string
  agentName: string
  vendor: string
  harnessAvailable: boolean
  provider: string
  providerName: string
  model: string
  modelName: string
  reasoningEffort: string
  keySuffix: string
  isDefault: boolean
  status: 'ready' | 'needs_setup'
  lastUsedAt: string | null
  connectionVerifiedAt: string | null
}

export type AgentProfileOption = Record<string, JSONDataTypes> & {
  agentId: string
  agentName: string
  vendor: string
  runnable: boolean
  provider: string
  providerName: string
  model: string
  modelName: string
  reasoningEfforts: string[]
}

export function isRunnableProfile(profile: AgentProfileView) {
  return profile.harnessAvailable && profile.status === 'ready'
}
