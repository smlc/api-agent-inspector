import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Tokens from 'csrf'
import {
  createSecretKeyring,
  decryptSecret,
  defaultEncryptionKeyId,
} from '@api-agent-inspector/credential-crypto'
import {
  apiConnectionCredentialRef,
  type CreateEvaluationRequest,
} from '@api-agent-inspector/shared'
import Api from '#models/api'
import ApiConnection from '#models/api_connection'
import ApiConnectionVersion from '#models/api_connection_version'
import EvaluationRun from '#models/evaluation_run'
import ApiConnectionService from '#services/api_connection_service'
import CreateEvaluationService from '#services/create_evaluation_service'
import env from '#start/env'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { createTenantWithUser } from '#tests/helpers/tenancy'

const tokens = new Tokens()
const rawSecret = 'Bearer sk_test_never_return_this_value'
const rawWorkspaceValue = 'workspace-value-never-return'

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) throw new Error('Inertia page payload not found')
  return JSON.parse(match[1]) as {
    component: string
    props: Record<string, any>
  }
}

const validHeaders = [
  { name: 'Authorization', value: rawSecret },
  { name: 'X-Workspace-Id', value: rawWorkspaceValue },
]

test.group('API workspace', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('redirects guests away from the APIs screen', async ({ client }) => {
    const response = await client.get('/dashboard/apis').redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/login')
  })

  test('marks a saved http connection as unusable on the APIs screen', async ({
    client,
    assert,
  }) => {
    const tenant = await createTenantWithUser('apis-insecure@example.com')
    const api = await tenant.run(() =>
      Api.create({ name: 'Legacy API', docsUrl: 'https://legacy.example.com' })
    )
    await tenant.run(() =>
      new ApiConnectionService().save(api.publicId, {
        sandboxUrl: 'https://sandbox.legacy.example.com',
        connectionHeaders: validHeaders,
      })
    )
    await tenant.run(async () => {
      const connection = await ApiConnection.query().firstOrFail()
      connection.sandboxUrl = 'http://sandbox.legacy.example.com'
      await connection.save()
    })

    const response = await client.get('/dashboard/apis').loginAs(tenant.user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.props.apis[0].connection.usable, false)
    assert.equal(page.props.apis[0].connection.sandboxHost, 'sandbox.legacy.example.com')
  })

  test('lists only the current tenant APIs with their connection state', async ({
    client,
    assert,
  }) => {
    const tenantA = await createTenantWithUser('apis-a@example.com')
    const tenantB = await createTenantWithUser('apis-b@example.com')
    const own = await tenantA.run(() =>
      Api.create({ name: 'Own API', docsUrl: 'https://own.example.com' })
    )
    await tenantB.run(() =>
      Api.create({ name: 'Other tenant API', docsUrl: 'https://other.example.com' })
    )
    await tenantA.run(() =>
      new ApiConnectionService().save(own.publicId, {
        sandboxUrl: 'https://sandbox.own.example.com',
        connectionHeaders: validHeaders,
      })
    )

    const response = await client.get('/dashboard/apis').loginAs(tenantA.user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.component, 'dashboard/apis/index')
    assert.lengthOf(page.props.apis, 1)
    assert.equal(page.props.apis[0].id, own.publicId)
    assert.deepEqual(page.props.apis[0].connection.headerNames, ['Authorization', 'X-Workspace-Id'])
    assert.equal(page.props.apis[0].connection.sandboxHost, 'sandbox.own.example.com')
    assert.notInclude(response.text(), 'Other tenant API')
    assert.notInclude(response.text(), rawSecret)
  })

  test('returns 404 for another tenant API overview and connection', async ({ client }) => {
    const tenantA = await createTenantWithUser('apis-owner@example.com')
    const tenantB = await createTenantWithUser('apis-intruder@example.com')
    const otherApi = await tenantA.run(() =>
      Api.create({ name: 'Private API', docsUrl: 'https://private.example.com' })
    )

    const overview = await client.get(`/dashboard/apis/${otherApi.publicId}`).loginAs(tenantB.user)
    overview.assertStatus(404)

    const connection = await client
      .get(`/dashboard/apis/${otherApi.publicId}/connection`)
      .loginAs(tenantB.user)
    connection.assertStatus(404)
  })
})

test.group('API connection', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('saves encrypted headers and shows only header names afterwards', async ({
    client,
    assert,
    db,
  }) => {
    const { user, run, tenant } = await createTenantWithUser('connection-save@example.com')
    const api = await run(() => Api.create({ name: 'Acme', docsUrl: 'https://acme.example.com' }))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .put(`/dashboard/apis/${api.publicId}/connection`)
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({ sandboxUrl: 'https://sandbox.acme.example.com', connectionHeaders: validHeaders })
      .loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', `/dashboard/apis/${api.publicId}/connection`)

    const row = await run(() => ApiConnection.query().firstOrFail())
    assert.equal(row.tenantId, tenant.id)
    assert.equal(row.sandboxUrl, 'https://sandbox.acme.example.com')
    assert.deepEqual(row.headerNames, ['Authorization', 'X-Workspace-Id'])
    const storedEnvelope = JSON.stringify(row.encryptedHeaders)
    assert.notInclude(storedEnvelope, rawSecret)
    assert.notInclude(storedEnvelope, rawWorkspaceValue)

    const keyring = createSecretKeyring(
      env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY')!,
      env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY_ID') || defaultEncryptionKeyId
    )
    const decrypted = await decryptSecret(row.encryptedHeaders, keyring, {
      tenantId: tenant.id,
      credentialRef: apiConnectionCredentialRef(api.publicId, 1),
    })
    assert.deepEqual(JSON.parse(decrypted), validHeaders)

    await db.assertHas('api_connections', { sandbox_url: 'https://sandbox.acme.example.com' })

    const page = await client.get(`/dashboard/apis/${api.publicId}/connection`).loginAs(user)
    page.assertStatus(200)
    const payload = pagePayload(page.text())
    assert.equal(payload.component, 'dashboard/apis/connection')
    assert.deepEqual(payload.props.connection.headerNames, ['Authorization', 'X-Workspace-Id'])
    assert.notInclude(page.text(), rawSecret)
    assert.notInclude(page.text(), rawWorkspaceValue)
  })

  test('replaces the whole header set on a second save', async ({ assert }) => {
    const { run } = await createTenantWithUser('connection-replace@example.com')
    const api = await run(() => Api.create({ name: 'Acme', docsUrl: 'https://acme.example.com' }))
    const service = new ApiConnectionService()

    await run(() =>
      service.save(api.publicId, {
        sandboxUrl: 'https://sandbox.acme.example.com',
        connectionHeaders: validHeaders,
      })
    )
    const updated = await run(() =>
      service.save(api.publicId, {
        sandboxUrl: 'https://sandbox2.acme.example.com',
        connectionHeaders: [{ name: 'x-api-key', value: 'key-replacement-value' }],
      })
    )

    assert.deepEqual(updated.headerNames, ['x-api-key'])
    assert.equal(updated.sandboxHost, 'sandbox2.acme.example.com')
    const count = await run(() => ApiConnection.query().count('* as total'))
    assert.equal(Number(count[0].$extras.total), 1)
  })

  test('rejects reserved, duplicate, empty, and malformed headers without saving', async ({
    client,
    assert,
    db,
  }) => {
    const { user, run } = await createTenantWithUser('connection-invalid@example.com')
    const api = await run(() => Api.create({ name: 'Acme', docsUrl: 'https://acme.example.com' }))
    const csrfSecret = tokens.secretSync()

    const cases: { body: unknown; field: string }[] = [
      {
        body: {
          sandboxUrl: 'https://sandbox.acme.example.com',
          connectionHeaders: [{ name: 'Host', value: 'evil.example.com' }],
        },
        field: 'connectionHeaders.0.name',
      },
      {
        body: {
          sandboxUrl: 'https://sandbox.acme.example.com',
          connectionHeaders: [
            { name: 'Authorization', value: 'one' },
            { name: 'authorization', value: 'two' },
          ],
        },
        field: 'connectionHeaders.1.name',
      },
      {
        body: {
          sandboxUrl: 'https://sandbox.acme.example.com',
          connectionHeaders: [{ name: 'X-Empty', value: '   ' }],
        },
        field: 'connectionHeaders.0.value',
      },
      {
        body: {
          sandboxUrl: 'ftp://sandbox.acme.example.com',
          connectionHeaders: [{ name: 'Authorization', value: 'token' }],
        },
        field: 'sandboxUrl',
      },
      {
        body: {
          sandboxUrl: 'http://sandbox.acme.example.com',
          connectionHeaders: [{ name: 'Authorization', value: 'token' }],
        },
        field: 'sandboxUrl',
      },
      {
        body: {
          sandboxUrl: 'http://localhost:8080',
          connectionHeaders: [{ name: 'Authorization', value: 'token' }],
        },
        field: 'sandboxUrl',
      },
      {
        body: {
          sandboxUrl: 'https://sandbox.acme.example.com',
          connectionHeaders: [{ name: 'Bad Name', value: 'token' }],
        },
        field: 'connectionHeaders.0.name',
      },
    ]

    for (const { body, field } of cases) {
      const response = await client
        .put(`/dashboard/apis/${api.publicId}/connection`)
        .redirects(0)
        .withSession({ 'csrf-secret': csrfSecret })
        .header('x-csrf-token', tokens.create(csrfSecret))
        .json(body)
        .loginAs(user)

      response.assertStatus(302)
      const errors = response.flashMessage('inputErrorsBag') as Record<string, string[]>
      assert.isDefined(errors[field])
      assert.notInclude(response.text(), 'evil.example.com')
    }

    await db.assertCount('api_connections', 0)
  })

  test('returns 404 when saving a connection for another tenant API', async ({ client, db }) => {
    const tenantA = await createTenantWithUser('connection-owner@example.com')
    const tenantB = await createTenantWithUser('connection-intruder@example.com')
    const api = await tenantA.run(() =>
      Api.create({ name: 'Owned API', docsUrl: 'https://owned.example.com' })
    )
    const csrfSecret = tokens.secretSync()

    const response = await client
      .put(`/dashboard/apis/${api.publicId}/connection`)
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({ sandboxUrl: 'https://sandbox.owned.example.com', connectionHeaders: validHeaders })
      .loginAs(tenantB.user)

    response.assertStatus(404)
    await db.assertCount('api_connections', 0)
  })

  test('revokes the connection and blocks new evaluations until it is saved again', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser('connection-revoke@example.com')
    const api = await run(() => Api.create({ name: 'Acme', docsUrl: 'https://acme.example.com' }))
    const service = new ApiConnectionService()
    await run(() =>
      service.save(api.publicId, {
        sandboxUrl: 'https://sandbox.acme.example.com',
        connectionHeaders: validHeaders,
      })
    )
    const csrfSecret = tokens.secretSync()

    const response = await client
      .delete(`/dashboard/apis/${api.publicId}/connection`)
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', `/dashboard/apis/${api.publicId}/connection`)
    response.assertFlashMessage(
      'success',
      'API connection revoked. New evaluations need a new connection.'
    )
    const row = await run(() => ApiConnection.query().firstOrFail())
    assert.isNotNull(row.revokedAt)
    assert.isNull(await run(() => service.current(api)))

    await run(() =>
      service.save(api.publicId, {
        sandboxUrl: 'https://sandbox.acme.example.com',
        connectionHeaders: [{ name: 'x-api-key', value: 'key-after-revoke' }],
      })
    )
    const restored = await run(() => service.current(api))
    assert.equal(restored?.reference.credentialRef, `apiconn:${api.publicId}:v2`)
  })

  test('keeps a version that an unfinished run pins, and drops it once the run finishes', async ({
    assert,
  }) => {
    const { user, run } = await createTenantWithUser('connection-pins@example.com')
    const api = await run(() => Api.create({ name: 'Acme', docsUrl: 'https://acme.example.com' }))
    const service = new ApiConnectionService()
    const save = (value: string) =>
      run(() =>
        service.save(api.publicId, {
          sandboxUrl: 'https://sandbox.acme.example.com',
          connectionHeaders: [{ name: 'x-api-key', value }],
        })
      )
    const request: CreateEvaluationRequest = {
      apiId: api.publicId,
      agentIds: ['codex'],
      areaIds: ['core'],
      shared: validSharedPins,
      authentication: { method: 'bearer_token' },
    }

    await save('key-version-one')
    await run(() => new CreateEvaluationService(() => true).handle(request, user.id))
    await save('key-version-two')

    const pinned = await run(() => ApiConnectionVersion.query().orderBy('version'))
    assert.deepEqual(
      pinned.map((version) => version.version),
      [1, 2]
    )

    await run(() => EvaluationRun.query().update({ status: 'completed' }))
    await save('key-version-three')

    const remaining = await run(() => ApiConnectionVersion.query().orderBy('version'))
    assert.deepEqual(
      remaining.map((version) => version.credentialRef),
      [`apiconn:${api.publicId}:v3`]
    )
  })
})

test.group('Add API', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('redirects unauthenticated requests to the login page', async ({ client }) => {
    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })

    response.assertStatus(302)
    response.assertHeader('location', '/login')
  })

  test('rejects the request when the CSRF token is missing', async ({ client, db }) => {
    const { user } = await createTenantWithUser()

    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .form({
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage('error')
    await db.assertCount('apis', 0)
  })

  test('stores a new API in the database for an authenticated user', async ({
    client,
    db,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()

    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        name: 'Acme Payments',
        docsUrl: 'https://docs.acme.com',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/overview')
    await db.assertHas('apis', {
      name: 'Acme Payments',
      docs_url: 'https://docs.acme.com',
    })

    const api = await run(() => Api.query().firstOrFail())
    assert.match(api.publicId, /^api_[A-Za-z0-9_-]{15}$/)
    assert.equal(api.tenantId, user.tenantId)
  })

  test('rejects invalid input and does not create the API', async ({ client, db, assert }) => {
    const { user } = await createTenantWithUser()

    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/dashboard/apis')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        name: 'A',
        docsUrl: 'not-a-url',
      })
      .loginAs(user)

    response.assertStatus(302)
    const errors = response.flashMessage('inputErrorsBag') as Record<string, string[]>
    assert.property(errors, 'name')
    assert.property(errors, 'docsUrl')
    await db.assertCount('apis', 0)
  })
})
