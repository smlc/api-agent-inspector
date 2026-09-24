import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { TenantContext } from '#services/tenant_context'

export default class TenantMiddleware {
  async handle({ auth, response }: HttpContext, next: NextFn) {
    const user = auth.user

    if (!user?.tenantId) {
      return response.forbidden('No tenant is associated with this account')
    }

    return TenantContext.run(user.tenantId, () => next())
  }
}
