import type { HttpContext } from '@adonisjs/core/http'
import Api from '#models/api'

export default class EvaluationsController {
  async create({ inertia, response }: HttpContext) {
    const api = await Api.query().orderBy('createdAt', 'desc').first()

    if (!api) {
      return response.redirect().toRoute('dashboard.overview')
    }

    return inertia.render('dashboard/evaluations/new', {
      api: { name: api.name, docsUrl: api.docsUrl },
    })
  }
}
