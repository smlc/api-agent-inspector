import type { HttpContext } from '@adonisjs/core/http'
import { errors as vineErrors } from '@vinejs/vine'
import ApiCatalogService from '#services/api_catalog_service'
import ApiConnectionService, {
  ApiConnectionStorageError,
  ApiConnectionValidationError,
  type SaveApiConnectionInput,
} from '#services/api_connection_service'
import { updateApiConnectionValidator } from '#validators/api_connection'

export default class ApiConnectionsController {
  async show({ inertia, params, request }: HttpContext) {
    const { api, connection } = await new ApiCatalogService().find(params.id)
    return inertia.render('dashboard/apis/connection', {
      api,
      connection,
      csrfToken: request.csrfToken,
      credentialStorageReady: new ApiConnectionService().isStorageReady(),
    })
  }

  async update({ params, request, response, session }: HttpContext) {
    let payload: SaveApiConnectionInput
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

  async destroy({ params, response, session }: HttpContext) {
    await new ApiConnectionService().revoke(params.id)
    session.flash('success', 'API connection revoked. New evaluations need a new connection.')
    return response.redirect().toRoute('dashboard.apis.connection', { id: params.id })
  }
}
