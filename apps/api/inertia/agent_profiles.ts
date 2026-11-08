import type { JSONDataTypes } from '@adonisjs/core/types/transformers'

export type ProviderModel = Record<string, JSONDataTypes> & {
  id: string
  displayName: string
  family: string
  tier: string
  status: string
  createdAt: string | null
  ownedBy: string | null
  contextWindow: number | null
  shutdownDate: string | null
  compatibleHarnesses: string[]
  supportsReasoningEffort: boolean
  reasoningEfforts: string[]
  badges: string[]
  isLatestInFamily: boolean
  isFlagship: boolean
  rank: number | null
  source: string
}

export type ProviderModelCatalog = Record<string, JSONDataTypes> & {
  provider: string
  providerName: string
  agentId?: string
  fetchedAt: string
  source: string
  stale: boolean
  totalAvailable: number
  models: ProviderModel[]
  flagshipModelId: string | null
  error?: string
}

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

export type ProviderCatalogByProvider = Record<string, ProviderModelCatalog>
