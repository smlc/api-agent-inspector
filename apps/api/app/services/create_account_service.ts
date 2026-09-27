import User from '#models/user'
import Tenant from '#models/tenant'
import db from '@adonisjs/lucid/services/db'

export default class CreateAccountService {
  async handle(payload: { email: string; password: string }, organizationName: string) {
    return db.transaction(async (trx) => {
      const tenant = await Tenant.create({ name: organizationName }, { client: trx })

      return User.create({ ...payload, tenantId: tenant.id }, { client: trx })
    })
  }
}
