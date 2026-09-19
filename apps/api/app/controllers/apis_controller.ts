import type { HttpContext } from '@adonisjs/core/http'
import Api from '#models/api'
import { createApiValidator } from '#validators/api'

export default class ApisController {
  async store({ request, response, session }: HttpContext) {
    const payload = await request.validateUsing(createApiValidator)
    const api = await Api.create(payload)

    session.flash('apiCreated', `API "${api.name}" was created`)

    return response.redirect().toRoute('dashboard.overview')
  }
}
