import type { HttpContext } from '@adonisjs/core/http'
import { errors as vineErrors } from '@vinejs/vine'
import ApiConnectionService, {
  ApiConnectionStorageError,
  ApiConnectionValidationError,
} from '#services/api_connection_service'
import { updateApiConnectionValidator } from '#validators/api_connection'

export default class ApiConnectionsController {
  async show({ inertia, params, request }: HttpContext) {
    const service = new ApiConnectionService()
    const { api, connection } = await service.find(params.id)
    return inertia.render('dashboard/apis/connection', {
      api,
      connection,
      csrfToken: request.csrfToken,
      credentialStorageReady: service.isStorageReady(),
    })
  }

  async update({ params, request, response, session }: HttpContext) {
    let payload: { sandboxUrl: string; connectionHeaders: { name: string; value: string }[] }
    try {
      payload = await request.validateUsing(updateApiConnectionValidator)
    } catch (error) {
      if (!(error instanceof vineErrors.E_VALIDATION_ERROR)) throw error
      session.flashValidationErrors(error, false)
      return response.redirect().back()
    }

    try {
      await new ApiConnectionService().save(params.id, payload)
    } catch (error) {
      if (error instanceof ApiConnectionValidationError) {
        session.flash('inputErrorsBag', error.fieldErrors)
        session.flash('error', 'The API connection was not saved. Check the highlighted fields.')
        return response.redirect().back()
      }
      if (error instanceof ApiConnectionStorageError) {
        session.flash('error', 'Secure credential storage is not configured for this environment.')
        return response.redirect().back()
      }
      throw error
    }

    session.flash('success', 'API connection saved. Its previous headers were replaced.')
    return response.redirect().toRoute('dashboard.apis.connection', { id: params.id })
  }
}
