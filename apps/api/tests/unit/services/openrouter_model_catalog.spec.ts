import { test } from '@japa/runner'
import {
  partitionByProvider,
  parseOpenRouterModels,
  pickLast6Flagship,
} from '#services/openrouter_model_catalog'
import OpenRouterModelCatalogService, {
  buildCuratedCatalogs,
  clearOpenRouterCatalogCache,
} from '#services/openrouter_model_catalog_service'
import { OutboundHttpClient } from '#clients/outbound_http_client'
import type { OutboundHttpRequest, OutboundHttpResponse } from '#clients/outbound_http_client'
import { PROVIDER_CATALOG_CONFIGS } from '@api-agent-inspector/shared'

function entry(id: string, created: string, overrides: Record<string, unknown> = {}) {
  const ts = Math.floor(new Date(created).getTime() / 1000)
  const author = id.split('/')[0]
  const native = id.split('/')[1]
  return {
    id,
    canonical_slug: `${id}-${created.replace(/-/g, '').slice(0, 8)}`,
    name: `${author}: ${native}`,
    created: ts,
    context_length: 1000000,
    architecture: { modality: 'text->text', output_modalities: ['text'] },
    supported_parameters: ['tools', 'reasoning_effort'],
    endpoints: ['/api/v1/chat/completions', '/api/v1/responses'],
    reasoning: {
      mandatory: false,
      supported_efforts: ['low', 'medium', 'high'],
      default_effort: 'medium',
    },
    benchmarks: { artificial_analysis: { coding_index: 70 } },
    ...overrides,
  }
}

const fixtureBody = {
  data: [
    entry('openai/gpt-6.1-terra', '2026-10-26'),
    entry('openai/gpt-6.1-terra-pro', '2026-10-26'),
    entry('openai/gpt-6.1-terra:batch', '2026-10-26'),
    entry('openai/gpt-6.1-sol', '2026-09-29'),
    entry('openai/gpt-5.3-codex', '2026-02-24'),
    entry('openai/gpt-5.2-codex', '2026-01-14'),
    entry('openai/gpt-5.1-codex', '2025-11-13'),
    entry('~openai/gpt-latest', '2026-11-01'),
    entry('anthropic/claude-haiku-5.5', '2026-10-07'),
    entry('anthropic/claude-sonnet-5.5', '2026-09-28'),
    entry('anthropic/claude-opus-5.5', '2026-09-22'),
    entry('anthropic/claude-fable-5.1', '2026-09-01'),
    entry('anthropic/claude-opus-5', '2026-07-24'),
    entry('anthropic/claude-sonnet-5', '2026-06-30'),
    entry('anthropic/claude-fable-5', '2026-06-09'),
    entry('anthropic/claude-opus-4.8', '2026-05-27'),
    entry('google/gemini-4-argon', '2026-10-13'),
    entry('google/gemini-3.8-flash', '2026-09-02'),
    entry('google/gemini-omni-1.2-flash', '2026-11-05', {
      supported_parameters: ['reasoning_effort'],
    }),
    entry('google/gemini-nano-banana-2.1', '2026-10-06'),
    entry('liquid/lfm-3-1.7b', '2026-11-06'),
  ],
}

test.group('OpenRouter pure helpers', () => {
  test('parse drops variants and tilde aliases and strips author prefix', ({ assert }) => {
    const models = parseOpenRouterModels(fixtureBody)
    const ids = models.map((model) => model.id)
    assert.notInclude(ids, 'gpt-6.1-terra:batch')
    assert.notInclude(ids.join(','), '~')
    assert.include(ids, 'gpt-6.1-terra')
    assert.include(ids, 'gpt-5.3-codex')
    assert.notInclude(ids, 'lfm-3-1.7b')
    const codex = models.find((model) => model.id === 'gpt-5.3-codex')!
    assert.equal(codex.ownedBy, 'openai')
    assert.deepEqual(codex.compatibleHarnesses, ['codex', 'opencode'])
    assert.isTrue(codex.id.indexOf('/') === -1)
  })

  test('partition groups by provider', ({ assert }) => {
    const models = parseOpenRouterModels(fixtureBody)
    const partitioned = partitionByProvider(models)
    assert.isTrue(partitioned.openai.length >= 5)
    assert.isTrue(partitioned.anthropic.length >= 7)
    assert.isTrue(partitioned.google.length >= 2)
  })

  test('pickLast6Flagship returns six for Anthropic with flagship scoring above pure newest', ({
    assert,
  }) => {
    const models = parseOpenRouterModels(fixtureBody)
    const anthropic = models.filter((model) => model.ownedBy === 'anthropic')
    const picked = pickLast6Flagship(anthropic, PROVIDER_CATALOG_CONFIGS.anthropic.hints)
    assert.lengthOf(picked, 6)
    const ids = picked.map((model) => model.id)
    assert.include(ids, 'claude-opus-5.5')
    assert.include(ids, 'claude-haiku-5.5')
    assert.isTrue(ids.indexOf('claude-opus-5.5') < ids.indexOf('claude-haiku-5.5'))
    assert.deepEqual(
      picked.map((model) => model.rank),
      [0, 1, 2, 3, 4, 5]
    )
  })

  test('pickLast6Flagship orders OpenAI by recency', ({ assert }) => {
    const models = parseOpenRouterModels(fixtureBody)
    const openai = models.filter((model) => model.ownedBy === 'openai')
    const picked = pickLast6Flagship(openai, PROVIDER_CATALOG_CONFIGS.openai.hints)
    assert.lengthOf(picked, 6)
    const times = picked.map((model) => Date.parse(model.createdAt!))
    const sorted = [...times].sort((a, b) => b - a)
    assert.deepEqual(times, sorted)
  })

  test('excludes non-flagship google rows such as omni and image models', ({ assert }) => {
    const models = parseOpenRouterModels(fixtureBody)
    const google = models.filter((model) => model.ownedBy === 'google')
    const picked = pickLast6Flagship(google, PROVIDER_CATALOG_CONFIGS.google.hints)
    const ids = picked.map((model) => model.id)
    assert.notInclude(ids, 'gemini-omni-1.2-flash')
    assert.notInclude(ids, 'gemini-nano-banana-2.1')
    assert.include(ids, 'gemini-4-argon')
  })
})

class FakeOpenRouterHttp extends OutboundHttpClient {
  calls = 0
  constructor(
    private body: unknown,
    private status = 200,
    private fail = false
  ) {
    super()
  }
  override async request(_input: OutboundHttpRequest): Promise<OutboundHttpResponse> {
    this.calls += 1
    if (this.fail) throw new Error('boom')
    return { status: this.status, ok: this.status >= 200 && this.status < 300, body: this.body }
  }
}

test.group('OpenRouter catalog service', () => {
  test('cache hit avoids a second fetch', async ({ assert }) => {
    clearOpenRouterCatalogCache()
    const fake = new FakeOpenRouterHttp(fixtureBody)
    const service = new OpenRouterModelCatalogService(fake)
    const first = await service.getCatalogByProvider()
    const second = await service.getCatalogByProvider()
    assert.equal(fake.calls, 1)
    assert.equal(first.openai.models.length, 6)
    assert.equal(second.openai.source, 'live')
  })

  test('failure serves curated as stale without throwing', async ({ assert }) => {
    clearOpenRouterCatalogCache()
    const fake = new FakeOpenRouterHttp(null, 500)
    const service = new OpenRouterModelCatalogService(fake)
    const catalog = await service.getCatalogByProvider()
    assert.equal(catalog.openai.source, 'curated')
    assert.isTrue(catalog.openai.stale)
    assert.equal(catalog.openai.models.length, 6)
    assert.include(
      catalog.anthropic.models.map((model) => model.id),
      'claude-opus-5.5'
    )
  })

  test('harness filter narrows Codex catalog', async ({ assert }) => {
    clearOpenRouterCatalogCache()
    const fake = new FakeOpenRouterHttp(fixtureBody)
    const service = new OpenRouterModelCatalogService(fake)
    const catalog = await service.getCatalogByProvider({ agentId: 'codex' })
    for (const model of catalog.openai.models) {
      assert.include(model.compatibleHarnesses, 'codex')
    }
  })

  test('curated builder matches shared configs', ({ assert }) => {
    const catalog = buildCuratedCatalogs('2026-11-08T00:00:00.000Z', 'down')
    assert.equal(catalog.openai.source, 'curated')
    assert.equal(catalog.openai.models.length, 6)
    assert.equal(catalog.google.source, 'curated')
  })

  test('force refresh refetches', async ({ assert }) => {
    clearOpenRouterCatalogCache()
    const fake = new FakeOpenRouterHttp(fixtureBody)
    const service = new OpenRouterModelCatalogService(fake)
    await service.getCatalogByProvider()
    await service.getCatalogByProvider({ forceRefresh: true })
    assert.equal(fake.calls, 2)
  })
})
