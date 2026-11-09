import app from '@adonisjs/core/services/app'
import { OutboundHttpClient } from '#clients/outbound_http_client'
import {
  filterByHarness,
  mapProviders,
  parseOpenRouterModels,
  pickCatalogs,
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

const LIVE_TTL_MS = 10 * 60 * 1000
const FAILURE_TTL_MS = 60 * 1000
const FETCH_LIMIT = 200

interface CatalogSnapshot {
  models: ProviderModel[]
  fetchedAt: string
}

export interface CatalogState {
  live: CatalogSnapshot | null
  error: string | null
  expiresAtMs: number
}

export class OpenRouterCatalogCache {
  private state: CatalogState | null = null

  fresh(nowMs: number): CatalogState | null {
    return this.state && nowMs < this.state.expiresAtMs ? this.state : null
  }

  last(): CatalogState | null {
    return this.state
  }

  write(state: CatalogState): CatalogState {
    this.state = state
    return state
  }

  clear() {
    this.state = null
  }
}

const sharedCache = new OpenRouterCatalogCache()

export function clearOpenRouterCatalogCache() {
  sharedCache.clear()
}

export function buildCuratedCatalogs(
  fetchedAt: string,
  error?: string,
  agentId?: EvaluationAgentId
): ProviderModelCatalogByProvider {
  return mapProviders((provider): ProviderModelCatalog => {
    const config = PROVIDER_CATALOG_CONFIGS[provider]
    const models = filterByHarness(config.curatedModels, agentId).map((model) => ({
      ...model,
      source: 'curated' as const,
    }))
    return {
      provider,
      providerName: config.providerName,
      ...(agentId ? { agentId } : {}),
      fetchedAt,
      source: 'curated',
      stale: Boolean(error),
      totalAvailable: models.length,
      models,
      flagshipModelId: models[0]?.id ?? null,
      ...(error ? { error } : {}),
    }
  })
}

export default class OpenRouterModelCatalogService {
  constructor(
    private httpClient?: OutboundHttpClient,
    private cache: OpenRouterCatalogCache = sharedCache,
    private nowFn: () => Date = () => new Date()
  ) {}

  private async resolveHttp(): Promise<OutboundHttpClient> {
    return this.httpClient ?? (await app.container.make(OutboundHttpClient))
  }

  async getCatalogByProvider(options?: {
    agentId?: EvaluationAgentId
  }): Promise<ProviderModelCatalogByProvider> {
    const now = this.nowFn()
    const state = this.cache.fresh(now.getTime()) ?? (await this.refresh(now))
    return this.render(state, now, options?.agentId)
  }

  async getCatalog(
    provider: AgentModelProviderId,
    options?: { agentId?: EvaluationAgentId }
  ): Promise<ProviderModelCatalog> {
    const all = await this.getCatalogByProvider(options)
    return all[provider]
  }

  private async refresh(now: Date): Promise<CatalogState> {
    const previousLive = this.cache.last()?.live ?? null
    try {
      const snapshot = await this.fetchSnapshot(now)
      return this.cache.write({
        live: snapshot,
        error: null,
        expiresAtMs: now.getTime() + LIVE_TTL_MS,
      })
    } catch (error) {
      return this.cache.write({
        live: previousLive,
        error: error instanceof Error ? error.message : 'Catalog fetch failed',
        expiresAtMs: now.getTime() + FAILURE_TTL_MS,
      })
    }
  }

  private render(
    state: CatalogState,
    now: Date,
    agentId?: EvaluationAgentId
  ): ProviderModelCatalogByProvider {
    if (!state.live)
      return buildCuratedCatalogs(now.toISOString(), state.error ?? undefined, agentId)

    const { live, error } = state
    const picks = pickCatalogs(live.models, agentId)
    return mapProviders((provider): ProviderModelCatalog => {
      const { models, totalAvailable } = picks[provider]
      return {
        provider,
        providerName: PROVIDER_CATALOG_CONFIGS[provider].providerName,
        ...(agentId ? { agentId } : {}),
        fetchedAt: live.fetchedAt,
        source: error ? 'live-stale' : 'live',
        stale: Boolean(error),
        totalAvailable,
        models,
        flagshipModelId: models[0]?.id ?? null,
        ...(error ? { error } : {}),
      }
    })
  }

  private async fetchSnapshot(now: Date): Promise<CatalogSnapshot> {
    const http = await this.resolveHttp()
    const url = `${OPENROUTER_MODELS_URL}?sort=newest&limit=${FETCH_LIMIT}&output_modalities=text`
    const response = await http.request({ url, method: 'get', timeoutMs: 10000 })
    if (!response.ok) {
      throw new Error(`Catalog request failed with status ${response.status}`)
    }
    const models = parseOpenRouterModels(response.body)
    if (models.length === 0) {
      throw new Error('Catalog response was empty')
    }
    return { models, fetchedAt: now.toISOString() }
  }
}
