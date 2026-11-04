import type { HttpContext } from '@adonisjs/core/http'
import Api from '#models/api'
import ApiConnectionService from '#services/api_connection_service'
import { createApiValidator } from '#validators/api'

export default class ApisController {
  async index({ inertia }: HttpContext) {
    const apis = await new ApiConnectionService().listApis()
    return inertia.render('dashboard/apis/index', { apis })
  }

  async show({ inertia, params }: HttpContext) {
    const { api, connection } = await new ApiConnectionService().find(params.id)
    return inertia.render('dashboard/apis/show', { api, connection })
  }

  async store({ request, response, session }: HttpContext) {
    const payload = await request.validateUsing(createApiValidator)
    const api = await Api.create(payload)

    session.flash('apiCreated', `API "${api.name}" was created`)

    return response.redirect().toRoute('dashboard.overview')
  }
}
