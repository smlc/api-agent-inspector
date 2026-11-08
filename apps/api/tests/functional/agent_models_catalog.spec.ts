import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Tokens from 'csrf'
import AgentProfileConnectionService from '#services/agent_profile_connection_service'
import AgentProfilesService from '#services/agent_profiles_service'
import OpenRouterModelCatalogService, {
  clearOpenRouterCatalogCache,
} from '#services/openrouter_model_catalog_service'
import { OutboundHttpClient, type OutboundHttpResponse } from '#clients/outbound_http_client'
import type { OutboundHttpRequest } from '#clients/outbound_http_client'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { PROVIDER_CATALOG_CONFIGS } from '@api-agent-inspector/shared'

class FakeConnectionHttp extends OutboundHttpClient {
  override async request(_input: OutboundHttpRequest): Promise<OutboundHttpResponse> {
    return { status: 200, ok: true }
  }
}

class FakeCatalogHttp extends OutboundHttpClient {
  calls = 0
  constructor(private body: unknown) {
    super()
  }
  override async request(_input: OutboundHttpRequest): Promise<OutboundHttpResponse> {
    this.calls += 1
    return { status: 200, ok: true, body: this.body }
  }
}

function catalogFixture() {
  return {
    data: [
      {
        id: 'openai/gpt-5.3-codex',
        canonical_slug: 'openai/gpt-5.3-codex-20260224',
        name: 'OpenAI: GPT-5.3-Codex',
        created: Math.floor(new Date('2026-02-24').getTime() / 1000),
        context_length: 400000,
        supported_parameters: ['tools', 'reasoning_effort'],
        endpoints: ['/api/v1/responses'],
        reasoning: {
          mandatory: false,
          supported_efforts: ['low', 'medium', 'high'],
          default_effort: 'medium',
        },
        benchmarks: {},
      },
    ],
  }
}

const tokens = new Tokens()

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) throw new Error('Inertia page payload not found')
  return JSON.parse(match[1]) as { component: string; props: Record<string, unknown> }
}

test.group('Agent model catalog', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('renders Agents library with catalogByProvider', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()
    const response = await client.get('/dashboard/agents').loginAs(user)
    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.component, 'dashboard/agents/index')
    const catalog = page.props.catalogByProvider as Record<string, any>
    assert.exists(catalog.openai)
    assert.exists(catalog.anthropic)
    assert.exists(catalog.google)
    assert.lengthOf(catalog.openai.models, 6)
    assert.include(['live', 'curated', 'live-stale'], catalog.openai.source)
  })

  test('GET /models shape and global cache', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()
    clearOpenRouterCatalogCache()
    const first = await client.get('/dashboard/agents/models').loginAs(user)
    first.assertStatus(200)
    const body = first.body() as {
      catalogByProvider: Record<string, { models: unknown[]; fetchedAt: string }>
      fetchedAt: string
    }
    assert.exists(body.catalogByProvider.openai)
    assert.exists(body.fetchedAt)
    assert.isTrue(body.catalogByProvider.openai.models.length >= 1)
    const second = await client.get('/dashboard/agents/models').loginAs(user)
    second.assertStatus(200)
  })

  test('requires auth for /models', async ({ client }) => {
    const response = await client.get('/dashboard/agents/models').redirects(0)
    response.assertStatus(302)
  })

  test('does not accept or echo keys on /models', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()
    const response = await client
      .get('/dashboard/agents/models?apiKey=sk-should-not-echo')
      .loginAs(user)
    response.assertStatus(200)
    assert.notInclude(response.text(), 'sk-should-not-echo')
  })

  test('service cache avoids second fetch', async ({ assert }) => {
    clearOpenRouterCatalogCache()
    const fake = new FakeCatalogHttp(catalogFixture())
    const service = new OpenRouterModelCatalogService(fake)
    await service.getCatalogByProvider()
    await service.getCatalogByProvider()
    assert.equal(fake.calls, 1)
    clearOpenRouterCatalogCache()
  })

  test('create with a non-hardcoded curated model succeeds', async ({ assert }) => {
    const { run } = await createTenantWithUser()
    const model = PROVIDER_CATALOG_CONFIGS.openai.curatedModels[1]!.id
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeConnectionHttp()),
      new OpenRouterModelCatalogService(new FakeCatalogHttp(catalogFixture()))
    )
    const profile = await run(() =>
      service.create({
        name: 'Codex fresh',
        agentId: 'codex',
        provider: 'openai',
        model,
        reasoningEffort: 'high',
        apiKey: 'sk-test-key-5678',
        isDefault: false,
      })
    )
    assert.equal(profile.model, model)
  })

  test('create with an unknown model fails', async ({ assert }) => {
    const { run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeConnectionHttp()),
      new OpenRouterModelCatalogService(new FakeCatalogHttp(catalogFixture()))
    )
    await assert.rejects(
      () =>
        run(() =>
          service.create({
            name: 'Unknown',
            agentId: 'codex',
            provider: 'openai',
            model: 'totally-unknown-model',
            reasoningEffort: 'high',
            apiKey: 'sk-test-key-9999',
            isDefault: false,
          })
        ),
      /unsupported/
    )
  })

  test('historical models stay editable after being superseded', async ({ assert }) => {
    const { run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeConnectionHttp()),
      new OpenRouterModelCatalogService(new FakeCatalogHttp(catalogFixture()))
    )
    const created = await run(() =>
      service.create({
        name: 'Legacy',
        agentId: 'codex',
        provider: 'openai',
        model: 'gpt-5',
        reasoningEffort: 'high',
        apiKey: 'sk-legacy-key-1111',
        isDefault: false,
      })
    )
    const updated = await run(() =>
      service.update(created.id, {
        name: 'Legacy renamed',
        agentId: 'codex',
        provider: 'openai',
        model: 'gpt-5',
        reasoningEffort: 'high',
        isDefault: false,
      })
    )
    assert.equal(updated.model, 'gpt-5')
    assert.equal(updated.name, 'Legacy renamed')
  })

  test('renders form with catalogByProvider props', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()
    clearOpenRouterCatalogCache()
    const response = await client.get('/dashboard/agents/new').loginAs(user)
    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.component, 'dashboard/agents/form')
    const catalog = page.props.catalogByProvider as Record<string, any>
    assert.exists(catalog.openai)
    assert.isTrue(Array.isArray(catalog.openai.models))
    assert.isTrue(catalog.openai.models.length >= 1)
  })

  test('POST create redirects without leaking key', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()
    const csrfSecret = tokens.secretSync()
    const apiKey = 'sk-test-key-2222'
    const model = PROVIDER_CATALOG_CONFIGS.openai.curatedModels[0]!.id
    const response = await client
      .post('/dashboard/agents')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .form({
        name: 'Codex form',
        agentId: 'codex',
        provider: 'openai',
        model,
        reasoningEffort: 'high',
        apiKey,
        isDefault: 'false',
      })
      .loginAs(user)
    response.assertStatus(302)
    assert.notInclude(JSON.stringify(response.headers()), apiKey)
  })
})
