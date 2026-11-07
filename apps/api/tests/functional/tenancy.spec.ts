import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Tokens from 'csrf'
import Tenant from '#models/tenant'
import User from '#models/user'
import Api from '#models/api'
import CreateEvaluationService from '#services/create_evaluation_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { connectApi } from '#tests/helpers/api_connection'

const tokens = new Tokens()

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) {
    throw new Error('Inertia page payload not found in response')
  }
  return JSON.parse(match[1]) as Record<string, any>
}

test.group('Tenancy', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('signup creates a tenant and a user atomically', async ({ client, db, assert }) => {
    const csrfSecret = tokens.secretSync()
    const response = await client
      .post('/signup')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        organizationName: 'Acme Corp',
        fullName: 'Jane Doe',
        email: 'jane@acme.com',
        password: 'supersecret',
        passwordConfirmation: 'supersecret',
      })

    response.assertStatus(302)
    response.assertHeader('location', '/')

    await db.assertCount('tenants', 1)
    await db.assertCount('users', 1)

    const tenant = await Tenant.query().firstOrFail()
    const user = await User.query().firstOrFail()

    assert.equal(tenant.name, 'Acme Corp')
    assert.equal(user.tenantId, tenant.id)
    assert.match(tenant.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  test('does not expose another tenant APIs on the overview page', async ({ client, assert }) => {
    const tenantA = await createTenantWithUser('a@acme.com')
    const tenantB = await createTenantWithUser('b@acme.com')

    await tenantA.run(async () => {
      const api = await Api.create({ name: 'A API', docsUrl: 'https://a.example.com' })
      await connectApi(api)
      await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        },
        tenantA.user.id
      )
    })

    const response = await client.get('/dashboard/overview').loginAs(tenantB.user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.isNull(page.props.api)
    assert.deepEqual(page.props.recentEvaluations, [])
    assert.deepEqual(page.props.apiSummary, {
      total: 0,
      recent: 0,
      stale: 0,
      oldestStaleDays: null,
    })
    assert.equal(page.props.evaluationSummary.total, 0)
  })

  test('rejects creating an evaluation against another tenant API', async ({ client, db }) => {
    const tenantA = await createTenantWithUser('a@acme.com')
    const tenantB = await createTenantWithUser('b@acme.com')

    const aApi = await tenantA.run(() =>
      Api.create({ name: 'A API', docsUrl: 'https://a.example.com' })
    )
    await tenantA.run(() => connectApi(aApi))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/dashboard/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        apiId: aApi.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(tenantB.user)

    response.assertStatus(404)
    await db.assertCount('evaluations', 0)
  })
})
