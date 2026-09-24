import User from '#models/user'
import Tenant from '#models/tenant'
import db from '@adonisjs/lucid/services/db'
import { signupValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'

export default class NewAccountController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/signup', {})
  }

  async store({ request, response, auth }: HttpContext) {
    const { passwordConfirmation, organizationName, ...payload } =
      await request.validateUsing(signupValidator)

    const user = await db.transaction(async (trx) => {
      const tenant = await Tenant.create({ name: organizationName }, { client: trx })

      return User.create({ ...payload, tenantId: tenant.id }, { client: trx })
    })

    await auth.use('web').login(user)
    response.redirect().toRoute('home')
  }
}
