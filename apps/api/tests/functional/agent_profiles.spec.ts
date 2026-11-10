import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { errors as lucidErrors } from '@adonisjs/lucid'
import Tokens from 'csrf'
import { createSecretKeyring, decryptSecret } from '@api-agent-inspector/credential-crypto'
import Api from '#models/api'
import AgentProfile from '#models/agent_profile'
import AgentProfileCredential from '#models/agent_profile_credential'
import Evaluation from '#models/evaluation'
import AgentProfileConnectionService from '#services/agent_profile_connection_service'
import { AgentProfileConnectionError } from '#services/agent_profile_connection_service'
import CreateEvaluationService from '#services/create_evaluation_service'
import AgentProfilesService from '#services/agent_profiles_service'
import { AgentProfileInUseError } from '#services/agent_profiles_service'
import OpenRouterModelCatalogService, {
  clearOpenRouterCatalogCache,
} from '#services/openrouter_model_catalog_service'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import {
  OutboundHttpClient,
  type OutboundHttpRequest,
  type OutboundHttpResponse,
} from '#clients/outbound_http_client'
import env from '#start/env'
import { connectApi } from '#tests/helpers/api_connection'

class FakeOutboundHttpClient extends OutboundHttpClient {
  constructor(private readonly status = 200) {
    super()
  }

  async request(_input: OutboundHttpRequest): Promise<OutboundHttpResponse> {
    return { status: this.status, ok: this.status >= 200 && this.status < 300 }
  }
}

class FakeCatalogHttpClient extends OutboundHttpClient {
  async request(_input: OutboundHttpRequest): Promise<OutboundHttpResponse> {
    return {
      status: 200,
      ok: true,
      body: {
        data: [
          {
            id: 'openai/gpt-5.3-codex',
            canonical_slug: 'openai/gpt-5.3-codex-20260224',
            name: 'OpenAI: GPT-5.3-Codex',
            created: Math.floor(new Date('2026-02-24').getTime() / 1000),
            context_length: 400000,
            supported_parameters: ['tools', 'reasoning_effort'],
            endpoints: ['/api/v1/responses'],
            reasoning: { mandatory: false, supported_efforts: ['low', 'medium', 'high'] },
          },
          {
            id: 'anthropic/claude-sonnet-5',
            canonical_slug: 'anthropic/claude-sonnet-5-20260630',
            name: 'Anthropic: Claude Sonnet 5',
            created: Math.floor(new Date('2026-06-30').getTime() / 1000),
            context_length: 1000000,
            supported_parameters: ['tools', 'reasoning'],
            endpoints: ['/api/v1/responses'],
            reasoning: { mandatory: false, supported_efforts: ['low', 'medium', 'high'] },
          },
        ],
      },
    }
  }
}

function fakeCatalogs() {
  return new OpenRouterModelCatalogService(new FakeCatalogHttpClient())
}

const profileInput = {
  name: 'Codex · GPT-5.3-Codex',
  agentId: 'codex' as const,
  provider: 'openai' as const,
  model: 'gpt-5.3-codex',
  reasoningEffort: 'high',
  apiKey: 'sk-test-provider-key-1234',
  isDefault: true,
}
const tokens = new Tokens()

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) throw new Error('Inertia page payload not found in response')
  return JSON.parse(match[1]) as { component: string; props: Record<string, unknown> }
}

test.group('Agent profiles', (group) => {
  group.each.setup(() => {
    clearOpenRouterCatalogCache()
    return testUtils.db().migrate()
  })

  test('redirects guests away from the Agents page', async ({ client }) => {
    const response = await client.get('/dashboard/agents').redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/login')
  })

  test('renders the empty Agents state for the current tenant', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()
    const response = await client.get('/dashboard/agents').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.component, 'dashboard/agents/index')
    assert.deepEqual(page.props.profiles, [])
  })

  test('does not echo a rejected provider key from the connection test endpoint', async ({
    client,
    assert,
  }) => {
    const { user } = await createTenantWithUser()
    const csrfSecret = tokens.secretSync()
    const apiKey = 'sk-never-return-this-test-key'
    const response = await client
      .post('/dashboard/agents/test-connection')
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({ agentId: 'codex', provider: 'anthropic', apiKey })
      .loginAs(user)

    response.assertStatus(422)
    assert.notInclude(response.text(), apiKey)
    assert.include(response.text(), 'We could not verify that provider key')
  })

  test('returns validation errors for the connection test without echoing the key', async ({
    client,
    assert,
  }) => {
    const { user } = await createTenantWithUser()
    const csrfSecret = tokens.secretSync()
    const apiKey = `sk-${'x'.repeat(1000)}`
    const response = await client
      .post('/dashboard/agents/test-connection')
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({ agentId: 'codex', provider: 'openai', apiKey })
      .loginAs(user)

    response.assertStatus(422)
    response.assertBodyContains({ errors: [{ field: 'apiKey' }] })
    assert.notInclude(response.text(), apiKey)
  })

  test('does not flash an oversized provider key when a form submission fails validation', async ({
    client,
  }) => {
    const { user } = await createTenantWithUser()
    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/agents')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .form({
        name: 'Codex · GPT-5.3-Codex',
        agentId: 'codex',
        provider: 'openai',
        model: 'gpt-5.3-codex',
        reasoningEffort: 'high',
        apiKey: `sk-${'x'.repeat(1000)}`,
        isDefault: 'true',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMissing('apiKey')
  })

  test('reports a failed default-profile change as a flash error', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    const healthy = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )
    const failing = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient(401)),
      fakeCatalogs()
    )
    const view = await run(() => healthy.create(profileInput))
    await assert.rejects(
      () => run(() => failing.verifySavedConnection(view.id)),
      AgentProfileConnectionError
    )

    const csrfSecret = tokens.secretSync()
    const response = await client
      .post(`/dashboard/agents/${view.id}/default`)
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage(
      'error',
      'Verify the provider connection before making this profile the default'
    )
  })

  test('keeps one default profile per tenant', async ({ assert }) => {
    const { run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )

    const first = await run(() => service.create({ ...profileInput, name: 'First' }))
    const second = await run(() => service.create({ ...profileInput, name: 'Second' }))

    const profiles = await run(() => AgentProfile.query().orderBy('id', 'asc'))
    assert.deepEqual(
      profiles.map((profile) => [profile.publicId, Boolean(profile.isDefault)]),
      [
        [first.id, false],
        [second.id, true],
      ]
    )
  })

  test('stores the provider key encrypted and returns only safe profile metadata', async ({
    assert,
  }) => {
    const { run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )

    const profile = await run(() => service.create(profileInput))
    const stored = await run(() => AgentProfile.query().where('publicId', profile.id).firstOrFail())
    const credential = await run(() => AgentProfileCredential.query().firstOrFail())
    const envelope = JSON.parse(credential.encryptedSecret)

    assert.equal(profile.status, 'ready')
    assert.equal(profile.keySuffix, '1234')
    assert.notInclude(JSON.stringify(profile), profileInput.apiKey)
    assert.notInclude(credential.encryptedSecret, profileInput.apiKey)
    assert.equal(credential.agentProfileId, stored.id)
    assert.isTrue(stored.credentialRef.startsWith('agentcred_'))
    assert.equal(
      await decryptSecret(
        envelope,
        createSecretKeyring(env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY')!),
        { tenantId: stored.tenantId, credentialRef: stored.credentialRef }
      ),
      profileInput.apiKey
    )
  })

  test('renders saved profile metadata without returning the provider key', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )
    await run(() => service.create(profileInput))

    const response = await client.get('/dashboard/agents').loginAs(user)
    const page = pagePayload(response.text())
    const serialized = JSON.stringify(page.props)

    response.assertStatus(200)
    assert.deepEqual(
      (page.props.profiles as Array<Record<string, unknown>>)[0].name,
      profileInput.name
    )
    assert.notInclude(serialized, profileInput.apiKey)
  })

  test('rejects invalid provider credentials without creating a profile', async ({
    assert,
    db,
  }) => {
    const { run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient(401)),
      fakeCatalogs()
    )

    await assert.rejects(() => run(() => service.create(profileInput)), AgentProfileConnectionError)
    await db.assertCount('agent_profiles', 0)
    await db.assertCount('agent_profile_credentials', 0)
  })

  test('keeps another tenant from reading, editing, deleting, or selecting a profile', async ({
    assert,
    db,
  }) => {
    const owner = await createTenantWithUser()
    const intruder = await createTenantWithUser('intruder@acme.com')
    const healthy = new AgentProfileConnectionService(new FakeOutboundHttpClient())
    const ownerService = new AgentProfilesService(healthy, fakeCatalogs())
    const intruderService = new AgentProfilesService(healthy, fakeCatalogs())
    const profile = await owner.run(() => ownerService.create(profileInput))
    const intruderApi = await intruder.run(() =>
      Api.create({ name: 'Other Api', docsUrl: 'https://other.acme.com' })
    )
    await intruder.run(() => connectApi(intruderApi))
    const secretBefore = await owner.run(() =>
      AgentProfileCredential.query()
        .firstOrFail()
        .then((row) => row.encryptedSecret)
    )

    await assert.rejects(
      () => intruder.run(() => intruderService.find(profile.id)),
      lucidErrors.E_ROW_NOT_FOUND
    )
    await assert.rejects(
      () =>
        intruder.run(() =>
          intruderService.update(profile.id, {
            ...profileInput,
            name: 'Hijacked',
            apiKey: 'sk-intruder-provider-key-9999',
          })
        ),
      lucidErrors.E_ROW_NOT_FOUND
    )
    await assert.rejects(
      () => intruder.run(() => intruderService.setDefault(profile.id)),
      lucidErrors.E_ROW_NOT_FOUND
    )
    await assert.rejects(
      () => intruder.run(() => intruderService.verifySavedConnection(profile.id)),
      lucidErrors.E_ROW_NOT_FOUND
    )
    await assert.rejects(
      () => intruder.run(() => intruderService.remove(profile.id)),
      lucidErrors.E_ROW_NOT_FOUND
    )
    await assert.rejects(
      () =>
        intruder.run(() =>
          new CreateEvaluationService().handle(
            {
              apiId: intruderApi.publicId,
              agentIds: ['codex'],
              agentProfileIds: [profile.id],
              areaIds: ['core'],
              shared: validSharedPins,
              authentication: { method: 'bearer_token' },
            },
            intruder.user.id
          )
        ),
      /unavailable/
    )

    const ownerView = await owner.run(() => ownerService.find(profile.id))
    assert.equal(ownerView.name, profileInput.name)
    assert.equal(
      await owner.run(() =>
        AgentProfileCredential.query()
          .firstOrFail()
          .then((row) => row.encryptedSecret)
      ),
      secretBefore
    )
    await intruder.run(async () => {
      assert.lengthOf(await intruderService.list(), 0)
      await db.assertCount('evaluations', 0)
    })
  })

  test('stores a profile created by another tenant only in that tenant', async ({ assert }) => {
    const owner = await createTenantWithUser()
    const intruder = await createTenantWithUser('intruder@acme.com')
    const healthy = new AgentProfileConnectionService(new FakeOutboundHttpClient())
    const service = new AgentProfilesService(healthy, fakeCatalogs())

    await owner.run(() => service.create(profileInput))
    await intruder.run(() => service.create({ ...profileInput, name: 'Intruder profile' }))

    const ownerProfiles = await owner.run(() => service.list())
    const intruderProfiles = await intruder.run(() => service.list())
    assert.deepEqual(
      ownerProfiles.map((item) => item.name),
      [profileInput.name]
    )
    assert.deepEqual(
      intruderProfiles.map((item) => item.name),
      ['Intruder profile']
    )
  })

  test('keeps profiles isolated by tenant', async ({ assert }) => {
    const first = await createTenantWithUser('first@acme.com')
    const second = await createTenantWithUser('second@acme.com')
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )

    await first.run(() => service.create(profileInput))
    const firstProfiles = await first.run(() => service.list())
    const secondProfiles = await second.run(() => service.list())

    assert.lengthOf(firstProfiles, 1)
    assert.lengthOf(secondProfiles, 0)
  })

  test('selects a saved profile for an evaluation without copying its key into the snapshot', async ({
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )
    const { api, profile } = await run(async () => {
      const createdApi = await Api.create({
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      await connectApi(createdApi)
      const view = await service.create(profileInput)
      const createdProfile = await AgentProfile.query().where('publicId', view.id).firstOrFail()
      return { api: createdApi, profile: createdProfile }
    })

    await run(() =>
      new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          agentProfileIds: [profile.publicId],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        },
        user.id
      )
    )

    await run(async () => {
      const evaluation = await Evaluation.query().firstOrFail()
      const snapshot =
        typeof evaluation.configurationSnapshot === 'string'
          ? JSON.parse(evaluation.configurationSnapshot)
          : evaluation.configurationSnapshot
      const serializedSnapshot = JSON.stringify(snapshot)
      assert.include(serializedSnapshot, '"source":"agent_profile"')
      assert.deepEqual(snapshot.agentProfiles, [
        {
          profileId: profile.publicId,
          agentId: 'codex',
          provider: 'openai',
          model: 'gpt-5.3-codex',
          reasoningEffort: 'high',
          credentialRef: profile.credentialRef,
        },
      ])
      assert.notInclude(serializedSnapshot, profileInput.apiKey)
      await assert.rejects(
        () =>
          service.update(profile.publicId, { ...profileInput, apiKey: 'new-provider-key-5678' }),
        AgentProfileInUseError
      )
      await assert.rejects(() => service.remove(profile.publicId), AgentProfileInUseError)
    })
  })

  test('blocks evaluations until a failed saved connection is verified again', async ({
    assert,
    db,
  }) => {
    const { user, run } = await createTenantWithUser()
    const healthy = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )
    const failing = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient(401)),
      fakeCatalogs()
    )
    const { api, profile } = await run(async () => {
      const createdApi = await Api.create({
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      await connectApi(createdApi)
      const view = await healthy.create(profileInput)
      return { api: createdApi, profile: view }
    })

    await assert.rejects(
      () => run(() => failing.verifySavedConnection(profile.id)),
      AgentProfileConnectionError
    )
    const stored = await run(() => AgentProfile.query().where('publicId', profile.id).firstOrFail())
    assert.equal(stored.connectionStatus, 'failed')
    const failedView = await run(() => healthy.find(profile.id))
    assert.equal(failedView.status, 'needs_setup')

    await assert.rejects(
      () => run(() => healthy.setDefault(profile.id)),
      /Verify the provider connection/
    )
    await assert.rejects(
      () =>
        run(() =>
          new CreateEvaluationService().handle(
            {
              apiId: api.publicId,
              agentIds: ['codex'],
              agentProfileIds: [profile.id],
              areaIds: ['core'],
              shared: validSharedPins,
              authentication: { method: 'bearer_token' },
            },
            user.id
          )
        ),
      /Verify the provider connection/
    )
    await db.assertCount('evaluations', 0)

    await run(() => healthy.verifySavedConnection(profile.id))
    const recoveredView = await run(() => healthy.find(profile.id))
    assert.equal(recoveredView.status, 'ready')
  })

  test('keeps configured profiles out of evaluation selection until their harness is implemented', async ({
    assert,
    db,
  }) => {
    const { user, run } = await createTenantWithUser()
    const service = new AgentProfilesService(
      new AgentProfileConnectionService(new FakeOutboundHttpClient()),
      fakeCatalogs()
    )
    const { api, profile } = await run(async () => {
      const createdApi = await Api.create({
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      await connectApi(createdApi)
      const createdProfile = await service.create({
        ...profileInput,
        name: 'Claude Code · Sonnet 5',
        agentId: 'claude-code',
        provider: 'anthropic',
        model: 'claude-sonnet-5',
        isDefault: false,
      })
      return { api: createdApi, profile: createdProfile }
    })

    assert.isFalse(profile.harnessAvailable)
    await assert.rejects(
      () =>
        run(() =>
          new CreateEvaluationService().handle(
            {
              apiId: api.publicId,
              agentIds: ['claude-code'],
              agentProfileIds: [profile.id],
              areaIds: ['core'],
              shared: validSharedPins,
              authentication: { method: 'bearer_token' },
            },
            user.id
          )
        ),
      /not available for evaluation/
    )
    await db.assertCount('evaluations', 0)
  })
})
