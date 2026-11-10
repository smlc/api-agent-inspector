import {
  PROVIDER_CATALOG_CONFIGS,
  agentModelProviderIds,
  isAgentModelProviderId,
  type AgentModelProviderId,
  type EvaluationAgentId,
  type FlagshipHints,
  type ModelBadge,
  type ModelTier,
  type ProviderModel,
} from '@api-agent-inspector/shared'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function stringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is string => typeof entry === 'string')
}

function matchesAny(lowerText: string, needles: string[]): boolean {
  return needles.some((needle) => lowerText.includes(needle.toLowerCase()))
}

export function mapProviders<T>(
  build: (provider: AgentModelProviderId) => T
): Record<AgentModelProviderId, T> {
  return Object.fromEntries(
    agentModelProviderIds.map((provider) => [provider, build(provider)])
  ) as Record<AgentModelProviderId, T>
}

export function familyFromNativeId(nativeId: string, canonicalSlug?: string | null): string {
  const source = canonicalSlug ? canonicalSlug.split('/').slice(1).join('/') || nativeId : nativeId
  return source
    .replace(/-latest$/, '')
    .replace(/-\d{8}$/, '')
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
    .replace(/-\d{8}-.*$/, '')
}

function tierFor(nativeId: string, hints: FlagshipHints): ModelTier {
  const lower = nativeId.toLowerCase()
  if (lower.includes('codex')) return lower.includes('mini') ? 'mini' : 'codex'
  if (lower.includes('mini') || lower.includes('nano') || lower.includes('lite')) return 'mini'
  if (matchesAny(lower, hints.flagshipFamilies)) return 'flagship'
  if (matchesAny(lower, hints.balancedFamilies)) return 'balanced'
  return 'standard'
}

function tierWeight(tier: ModelTier): number {
  switch (tier) {
    case 'flagship':
      return 4
    case 'codex':
      return 3
    case 'balanced':
      return 2
    case 'mini':
      return 1
    case 'standard':
      return 0
  }
}

function createdMs(model: ProviderModel): number {
  if (!model.createdAt) return 0
  const parsed = Date.parse(model.createdAt)
  return Number.isNaN(parsed) ? 0 : parsed
}

export function parseOpenRouterModels(body: unknown): ProviderModel[] {
  if (!isRecord(body) || !Array.isArray(body.data)) return []

  const models: ProviderModel[] = []

  for (const raw of body.data) {
    if (!isRecord(raw)) continue
    const fullId = stringOrNull(raw.id)
    if (!fullId) continue
    if (fullId.startsWith('~') || fullId.includes(':batch') || fullId.includes(':free')) continue

    const slash = fullId.indexOf('/')
    if (slash === -1) continue
    const author = fullId.slice(0, slash).toLowerCase()
    const nativeId = fullId.slice(slash + 1)
    if (!nativeId) continue

    const provider = agentModelProviderIds.find(
      (candidate) => PROVIDER_CATALOG_CONFIGS[candidate].openRouterAuthor === author
    )
    if (!provider) continue
    const config = PROVIDER_CATALOG_CONFIGS[provider]

    const canonicalSlug = stringOrNull(raw.canonical_slug)
    const family = familyFromNativeId(nativeId, canonicalSlug)
    const name = stringOrNull(raw.name) ?? nativeId
    const displayName = name.replace(/^[^:]+:\s*/, '')

    const created = numberOrNull(raw.created)
    const createdAt = created ? new Date(created * 1000).toISOString() : null
    const contextWindow = numberOrNull(raw.context_length)

    const reasoning = isRecord(raw.reasoning) ? raw.reasoning : null
    const reasoningEfforts = reasoning ? stringArray(reasoning.supported_efforts) : []
    const supportsReasoningEffort =
      reasoningEfforts.length > 0 || Boolean(reasoning && typeof reasoning.mandatory === 'boolean')
    const effectiveReasoningEfforts =
      reasoningEfforts.length > 0 ? reasoningEfforts : config.defaultReasoningEfforts

    const endpoints = stringArray(raw.endpoints)
    const params = stringArray(raw.supported_parameters)
    const toolingReady = endpoints.includes('/api/v1/responses') && params.includes('tools')
    const compatibleHarnesses = config.supportedAgents.filter(
      (agent) => toolingReady || agent === 'opencode'
    )

    const tier = tierFor(nativeId, config.hints)
    const isFlagship = tier === 'flagship' || tier === 'codex'
    const badges: ModelBadge[] = []
    if (isFlagship) badges.push('flagship')
    if (tier === 'codex') badges.push('codex')
    if (supportsReasoningEffort) badges.push('reasoning')
    if (created && Date.now() - created * 1000 < 90 * 24 * 60 * 60 * 1000) badges.push('new')

    models.push({
      id: nativeId,
      displayName,
      family,
      tier,
      status: 'current',
      createdAt,
      ownedBy: provider,
      contextWindow,
      shutdownDate: null,
      compatibleHarnesses,
      supportsReasoningEffort,
      reasoningEfforts: effectiveReasoningEfforts,
      badges,
      isLatestInFamily: true,
      isFlagship,
      rank: null,
      source: 'live',
    })
  }

  return models
}

export function partitionByProvider(
  models: ProviderModel[]
): Record<AgentModelProviderId, ProviderModel[]> {
  const partitioned = mapProviders<ProviderModel[]>(() => [])
  for (const model of models) {
    if (isAgentModelProviderId(model.ownedBy)) partitioned[model.ownedBy].push(model)
  }
  return partitioned
}

export function filterByHarness<T extends { compatibleHarnesses: EvaluationAgentId[] }>(
  models: T[],
  agentId?: EvaluationAgentId
): T[] {
  if (!agentId) return models
  return models.filter((model) => model.compatibleHarnesses.includes(agentId))
}

function isExcludedByHints(model: ProviderModel, hints: FlagshipHints): boolean {
  const lower = model.id.toLowerCase()
  if (hints.excludeExact.includes(model.id)) return true
  if (matchesAny(lower, hints.excludeSubstrings)) return true
  const hasInclude =
    hints.includePrefixes.length === 0 ||
    hints.includePrefixes.some((prefix) => lower.startsWith(prefix.toLowerCase())) ||
    hints.includeExact.includes(model.id)
  return !hasInclude
}

function dedupeByFamily(models: ProviderModel[]): ProviderModel[] {
  const byFamily = new Map<string, ProviderModel>()
  for (const model of models) {
    const existing = byFamily.get(model.family)
    if (!existing || createdMs(model) > createdMs(existing)) {
      byFamily.set(model.family, model)
    }
  }
  return [...byFamily.values()]
}

function familyRank(model: ProviderModel, hints: FlagshipHints): number {
  const lowerId = model.id.toLowerCase()
  const lowerFamily = model.family.toLowerCase()
  return hints.flagshipFamilies.findIndex((needle) => {
    const lower = needle.toLowerCase()
    return lowerId.includes(lower) || lowerFamily.includes(lower)
  })
}

function flagshipScore(model: ProviderModel, hints: FlagshipHints): number {
  let score = tierWeight(model.tier) * 200
  if (model.isFlagship) score += 100
  const rank = familyRank(model, hints)
  if (rank >= 0) score += (hints.flagshipFamilies.length - rank) * 10
  score += (createdMs(model) / 86400000) * 5
  return score
}

function rankModels(models: ProviderModel[], hints: FlagshipHints): ProviderModel[] {
  if (hints.rankBy === 'recency') {
    return [...models].sort((a, b) => createdMs(b) - createdMs(a))
  }
  return models
    .map((model) => ({ model, score: flagshipScore(model, hints) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return createdMs(b.model) - createdMs(a.model)
    })
    .map((entry) => entry.model)
}

export function pickLast6Flagship(
  models: ProviderModel[],
  hints: FlagshipHints,
  limit = 6
): ProviderModel[] {
  const eligible = dedupeByFamily(models.filter((model) => !isExcludedByHints(model, hints)))
  const top = rankModels(eligible, hints).slice(0, limit)

  return top.map((model, index) => {
    const badges = [...new Set(model.badges)]
    if (index === 0 && !badges.includes('latest')) badges.push('latest')
    if (model.isFlagship && !badges.includes('flagship')) badges.push('flagship')
    if (model.tier === 'codex' && !badges.includes('codex')) badges.push('codex')
    if (model.supportsReasoningEffort && !badges.includes('reasoning')) badges.push('reasoning')
    return { ...model, rank: index, isLatestInFamily: true, badges }
  })
}

export interface PickedProviderCatalog {
  models: ProviderModel[]
  totalAvailable: number
}

export function pickCatalogs(
  models: ProviderModel[],
  agentId?: EvaluationAgentId
): Record<AgentModelProviderId, PickedProviderCatalog> {
  const partitioned = partitionByProvider(models)
  return mapProviders((provider) => {
    const hints = PROVIDER_CATALOG_CONFIGS[provider].hints
    const all = partitioned[provider]
    return {
      models: pickLast6Flagship(filterByHarness(all, agentId), hints),
      totalAvailable: dedupeByFamily(all.filter((model) => !isExcludedByHints(model, hints)))
        .length,
    }
  })
}
