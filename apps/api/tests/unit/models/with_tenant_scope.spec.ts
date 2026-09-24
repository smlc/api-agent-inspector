import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Api from '#models/api'
import Tenant from '#models/tenant'
import { createTenantWithUser } from '#tests/helpers/tenancy'

test.group('withTenantScope mixin', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('throws when querying without a tenant context', async ({ assert }) => {
    await assert.rejects(async () => Api.query(), /No active tenant context/)
  })

  test('throws when creating without a tenant context', async ({ assert }) => {
    await assert.rejects(
      async () => Api.create({ name: 'Acme', docsUrl: 'https://docs.acme.com' }),
      /No active tenant context/
    )
  })

  test('throws when creating with an explicit tenant id without a tenant context', async ({
    assert,
  }) => {
    const tenant = await Tenant.create({ name: 'Acme' })

    await assert.rejects(
      async () =>
        Api.create({ name: 'Acme', docsUrl: 'https://docs.acme.com', tenantId: tenant.id }),
      /No active tenant context/
    )
  })

  test('rejects creating with a tenant id that differs from the active tenant', async ({
    assert,
  }) => {
    const tenantA = await createTenantWithUser('a@acme.com')
    const tenantB = await createTenantWithUser('b@acme.com')

    await assert.rejects(
      async () =>
        tenantA.run(() =>
          Api.create({
            name: 'B API',
            docsUrl: 'https://b.example.com',
            tenantId: tenantB.tenant.id,
          })
        ),
      /Tenant ID does not match active tenant context/
    )
  })

  test('scopes queries to the active tenant', async ({ assert }) => {
    const tenantA = await createTenantWithUser('a@acme.com')
    const tenantB = await createTenantWithUser('b@acme.com')

    await tenantA.run(() => Api.create({ name: 'A API', docsUrl: 'https://a.example.com' }))
    await tenantB.run(() => Api.create({ name: 'B API', docsUrl: 'https://b.example.com' }))

    const visibleToA = await tenantA.run(() => Api.query())
    const visibleToB = await tenantB.run(() => Api.query())

    assert.lengthOf(visibleToA, 1)
    assert.equal(visibleToA[0].name, 'A API')
    assert.lengthOf(visibleToB, 1)
    assert.equal(visibleToB[0].name, 'B API')
  })

  test('finders never resolve another tenant row', async ({ assert }) => {
    const tenantA = await createTenantWithUser('a@acme.com')
    const tenantB = await createTenantWithUser('b@acme.com')

    const bApi = await tenantB.run(() =>
      Api.create({ name: 'B API', docsUrl: 'https://b.example.com' })
    )

    const found = await tenantA.run(() =>
      Api.findByOrFail('publicId', bApi.publicId)
        .then(() => 'found')
        .catch(() => 'not-found')
    )

    assert.equal(found, 'not-found')
  })
})
