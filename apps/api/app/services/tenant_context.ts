import { AsyncLocalStorage } from 'node:async_hooks'

const storage = new AsyncLocalStorage<{ tenantId: string }>()

export class TenantContext {
  static run<T>(tenantId: string, callback: () => T): T {
    return storage.run({ tenantId }, callback)
  }

  static getId(): string | undefined {
    return storage.getStore()?.tenantId
  }

  static getIdOrFail(): string {
    const tenantId = TenantContext.getId()
    if (!tenantId) {
      throw new Error(
        'No active tenant context. Wrap the work in TenantContext.run() or a request handled by the tenant middleware.'
      )
    }
    return tenantId
  }
}
