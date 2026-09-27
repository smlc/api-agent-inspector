import { signupValidator } from '#validators/user'
import CreateAccountService from '#services/create_account_service'
import type { HttpContext } from '@adonisjs/core/http'

export default class NewAccountController {
  async create({ inertia }: HttpContext) {
    return inertia.render('auth/signup', {})
  }

  async store({ request, response, auth }: HttpContext) {
    const { passwordConfirmation, organizationName, ...payload } =
      await request.validateUsing(signupValidator)

    const user = await new CreateAccountService().handle(payload, organizationName)

    await auth.use('web').login(user)
    response.redirect().toRoute('home')
  }
}
