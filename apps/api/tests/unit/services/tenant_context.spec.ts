import { test } from '@japa/runner'
import { TenantContext } from '#services/tenant_context'

test.group('TenantContext', () => {
  test('getId returns undefined outside a run', ({ assert }) => {
    assert.isUndefined(TenantContext.getId())
  })

  test('getIdOrFail throws outside a run', ({ assert }) => {
    assert.throws(() => TenantContext.getIdOrFail(), /No active tenant context/)
  })

  test('exposes the tenant id inside run and returns the callback value', ({ assert }) => {
    const result = TenantContext.run('tenant-1', () => {
      assert.equal(TenantContext.getIdOrFail(), 'tenant-1')
      return 42
    })

    assert.equal(result, 42)
    assert.isUndefined(TenantContext.getId())
  })

  test('propagates the context across async work', async ({ assert }) => {
    await TenantContext.run('tenant-2', async () => {
      await Promise.resolve()
      assert.equal(TenantContext.getIdOrFail(), 'tenant-2')
    })

    assert.isUndefined(TenantContext.getId())
  })

  test('nested runs shadow the outer tenant id', ({ assert }) => {
    TenantContext.run('tenant-outer', () => {
      TenantContext.run('tenant-inner', () => {
        assert.equal(TenantContext.getIdOrFail(), 'tenant-inner')
      })
      assert.equal(TenantContext.getIdOrFail(), 'tenant-outer')
    })
  })
})
