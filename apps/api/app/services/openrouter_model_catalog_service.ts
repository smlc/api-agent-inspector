import app from '@adonisjs/core/services/app'
import { OutboundHttpClient } from '#clients/outbound_http_client'
import {
  buildCatalogsFromModels,
  dedupeTotalAvailable,
  parseOpenRouterModels,
  partitionByProvider,
} from '#services/openrouter_model_catalog'
import {
  OPENROUTER_MODELS_URL,
  PROVIDER_CATALOG_CONFIGS,
  type AgentModelProviderId,
  type EvaluationAgentId,
  type ProviderModel,
  type ProviderModelCatalog,
  type ProviderModelCatalogByProvider,
} from '@api-agent-inspector/shared'

const CACHE_TTL_MS = 10 * 60 * 1000
const FETCH_LIMIT = 200

interface CacheEntry {
  partitioned: Record<AgentModelProviderId, ProviderModel[]>
  fetchedAt: string
  fetchedAtMs: number
  source: 'live' | 'curated'
  error?: string
}

let globalCache: CacheEntry | null = null

export function clearOpenRouterCatalogCache() {
  globalCache = null
}

export function buildCuratedCatalogs(
  fetchedAt: string,
  error?: string
): ProviderModelCatalogByProvider {
  const result = {} as ProviderModelCatalogByProvider
  for (const provider of Object.keys(PROVIDER_CATALOG_CONFIGS) as AgentModelProviderId[]) {
    const config = PROVIDER_CATALOG_CONFIGS[provider]
    const models = config.curatedModels.map((model) => ({ ...model, source: 'curated' as const }))
    result[provider] = {
      provider,
      providerName: config.providerName,
      fetchedAt,
      source: 'curated',
      stale: Boolean(error),
      totalAvailable: models.length,
      models,
      flagshipModelId: models[0]?.id ?? null,
      ...(error ? { error } : {}),
    }
  }
  return result
}

function catalogsFromPartitioned(
  partitioned: Record<AgentModelProviderId, ProviderModel[]>,
  fetchedAt: string,
  agentId?: EvaluationAgentId,
  source: ProviderModelCatalog['source'] = 'live',
  stale = false,
  error?: string
): ProviderModelCatalogByProvider {
  const picked = buildCatalogsFromModels(Object.values(partitioned).flat(), agentId)
  // buildCatalogsFromModels re-partitions; keep totalAvailable from partitioned dedupe
  const result = {} as ProviderModelCatalogByProvider
  for (const provider of Object.keys(partitioned) as AgentModelProviderId[]) {
    const config = PROVIDER_CATALOG_CONFIGS[provider]
    const models = picked[provider]
    const totalAvailable = dedupeTotalAvailable(partitioned[provider], config.hints)
    result[provider] = {
      provider,
      providerName: config.providerName,
      ...(agentId ? { agentId } : {}),
      fetchedAt,
      source,
      stale,
      totalAvailable,
      models,
      flagshipModelId: models[0]?.id ?? null,
      ...(error ? { error } : {}),
    }
  }
  return result
}

export default class OpenRouterModelCatalogService {
  constructor(
    private httpClient?: OutboundHttpClient,
    private nowFn: () => Date = () => new Date()
  ) {}

  private async resolveHttp(): Promise<OutboundHttpClient> {
    return this.httpClient ?? (await app.container.make(OutboundHttpClient))
  }

  private cacheIsFresh(entry: CacheEntry): boolean {
    return this.nowFn().getTime() - entry.fetchedAtMs < CACHE_TTL_MS
  }

  async getCatalogByProvider(options?: {
    agentId?: EvaluationAgentId
    forceRefresh?: boolean
  }): Promise<ProviderModelCatalogByProvider> {
    const now = this.nowFn()
    const fetchedAt = now.toISOString()

    if (!options?.forceRefresh && globalCache && this.cacheIsFresh(globalCache)) {
      if (globalCache.source === 'curated') {
        return buildCuratedCatalogs(globalCache.fetchedAt, globalCache.error)
      }
      return catalogsFromPartitioned(
        globalCache.partitioned,
        globalCache.fetchedAt,
        options?.agentId,
        'live'
      )
    }

    let entry: CacheEntry
    try {
      entry = await this.fetchOnce(fetchedAt)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Catalog fetch failed'
      if (globalCache && globalCache.source === 'live') {
        return catalogsFromPartitioned(
          globalCache.partitioned,
          globalCache.fetchedAt,
          options?.agentId,
          'live-stale',
          true,
          message
        )
      }
      const curated = buildCuratedCatalogs(fetchedAt, message)
      globalCache = {
        partitioned: partitionByProvider(
          Object.values(PROVIDER_CATALOG_CONFIGS).flatMap((config) => config.curatedModels)
        ),
        fetchedAt,
        fetchedAtMs: now.getTime(),
        source: 'curated',
        error: message,
      }
      return curated
    }

    globalCache = entry
    return catalogsFromPartitioned(entry.partitioned, entry.fetchedAt, options?.agentId, 'live')
  }

  async getCatalog(
    provider: AgentModelProviderId,
    options?: { agentId?: EvaluationAgentId; forceRefresh?: boolean }
  ): Promise<ProviderModelCatalog> {
    const all = await this.getCatalogByProvider(options)
    return all[provider]
  }

  private async fetchOnce(fetchedAt: string): Promise<CacheEntry> {
    const http = await this.resolveHttp()
    const now = this.nowFn()
    const url = `${OPENROUTER_MODELS_URL}?sort=newest&limit=${FETCH_LIMIT}&output_modalities=text`

    let response
    try {
      response = await http.request({ url, method: 'get', timeoutMs: 10000 })
    } catch (error) {
      throw error instanceof Error ? error : new Error('Catalog fetch failed')
    }

    if (!response.ok) {
      throw new Error(`Catalog request failed with status ${response.status}`)
    }

    const body = response.body ?? response.json
    const models = parseOpenRouterModels(body)
    if (models.length === 0) {
      throw new Error('Catalog response was empty')
    }

    const partitioned = partitionByProvider(models)
    return {
      partitioned,
      fetchedAt,
      fetchedAtMs: now.getTime(),
      source: 'live',
    }
  }
}
