import Tenant from '#models/tenant'
import User from '#models/user'
import { TenantContext } from '#services/tenant_context'

export async function createTenantWithUser(email = 'jane@acme.com') {
  const tenant = await Tenant.create({ name: 'Acme' })
  const user = await User.create({ email, password: 'supersecret', tenantId: tenant.id })

  return {
    tenant,
    user,
    run: <T>(callback: () => T): T => TenantContext.run(tenant.id, callback),
  }
}
