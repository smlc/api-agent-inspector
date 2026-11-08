import type { HttpContext } from '@adonisjs/core/http'
import { errors as vineErrors } from '@vinejs/vine'
import { AgentProfileConnectionError } from '#services/agent_profile_connection_service'
import AgentProfileConnectionService from '#services/agent_profile_connection_service'
import AgentProfilesService, {
  AgentCredentialEncryptionError,
  AgentProfileInUseError,
  AgentProfileValidationError,
} from '#services/agent_profiles_service'
import type { SaveAgentProfileInput } from '#services/agent_profiles_service'
import { agentProfileOptions } from '#services/agent_profile_catalog'
import OpenRouterModelCatalogService from '#services/openrouter_model_catalog_service'
import {
  createAgentProfileValidator,
  testAgentProfileConnectionValidator,
  updateAgentProfileValidator,
} from '#validators/agent_profile'
import { evaluationAgentIds } from '@api-agent-inspector/shared'

function asJson(value: unknown): any {
  return JSON.parse(JSON.stringify(value))
}

function profileFailureMessage(error: unknown): string | null {
  if (error instanceof AgentProfileConnectionError) {
    return 'We could not verify that provider key. Check the key and try again.'
  }
  if (error instanceof AgentCredentialEncryptionError) {
    return 'Secure provider-key storage is not configured for this environment.'
  }
  if (error instanceof AgentProfileInUseError || error instanceof AgentProfileValidationError) {
    return error.message
  }
  return null
}

export default class AgentProfilesController {
  async index({ inertia }: HttpContext) {
    const service = new AgentProfilesService()
    const profiles = await service.list()
    const catalogByProvider = await new OpenRouterModelCatalogService().getCatalogByProvider()
    return inertia.render('dashboard/agents/index', {
      profiles: asJson(profiles),
      catalogByProvider: asJson(catalogByProvider),
      credentialStorageReady: service.isCredentialStorageReady(),
    })
  }

  async create({ inertia, request }: HttpContext) {
    const service = new AgentProfilesService()
    const catalogByProvider = await new OpenRouterModelCatalogService().getCatalogByProvider()
    return inertia.render('dashboard/agents/form', {
      mode: 'create',
      profile: null,
      options: asJson(agentProfileOptions),
      catalogByProvider: asJson(catalogByProvider),
      csrfToken: request.csrfToken,
      credentialStorageReady: service.isCredentialStorageReady(),
    })
  }

  async edit({ inertia, params, request }: HttpContext) {
    const service = new AgentProfilesService()
    const profile = await service.find(params.id)
    const catalogByProvider = await new OpenRouterModelCatalogService().getCatalogByProvider()
    return inertia.render('dashboard/agents/form', {
      mode: 'edit',
      profile: asJson(profile),
      options: asJson(agentProfileOptions),
      catalogByProvider: asJson(catalogByProvider),
      csrfToken: request.csrfToken,
      credentialStorageReady: service.isCredentialStorageReady(),
    })
  }

  async models({ request, response }: HttpContext) {
    const agentIdParam = request.qs().agentId
    const agentId =
      typeof agentIdParam === 'string' && evaluationAgentIds.includes(agentIdParam as never)
        ? (agentIdParam as (typeof evaluationAgentIds)[number])
        : undefined
    const forceRefresh = request.qs().refresh === 'true' || request.qs().refresh === '1'
    const catalogByProvider = await new OpenRouterModelCatalogService().getCatalogByProvider({
      ...(agentId ? { agentId } : {}),
      forceRefresh,
    })
    const fetchedAt =
      catalogByProvider.openai?.fetchedAt ??
      catalogByProvider.anthropic?.fetchedAt ??
      new Date().toISOString()
    return response.ok({ catalogByProvider, fetchedAt })
  }

  async store({ request, response, session }: HttpContext) {
    let payload: SaveAgentProfileInput
    try {
      payload = (await request.validateUsing(createAgentProfileValidator)) as SaveAgentProfileInput
    } catch (error) {
      if (!(error instanceof vineErrors.E_VALIDATION_ERROR)) throw error
      session.flashValidationErrors(error, false)
      return response.redirect().back()
    }
    try {
      const profile = await new AgentProfilesService().create(payload)
      session.flash(
        'success',
        profile.harnessAvailable
          ? 'Agent profile saved and ready to run'
          : 'Agent profile saved; harness execution is coming soon'
      )
    } catch (error) {
      const message = profileFailureMessage(error)
      if (!message) throw error
      session.flash('error', message)
      return response.redirect().back()
    }
    return response.redirect().toRoute('dashboard.agents.index')
  }

  async update({ params, request, response, session }: HttpContext) {
    let payload: SaveAgentProfileInput
    try {
      payload = (await request.validateUsing(updateAgentProfileValidator)) as SaveAgentProfileInput
    } catch (error) {
      if (!(error instanceof vineErrors.E_VALIDATION_ERROR)) throw error
      session.flashValidationErrors(error, false)
      return response.redirect().back()
    }
    try {
      const profile = await new AgentProfilesService().update(params.id, payload)
      session.flash(
        'success',
        profile.harnessAvailable
          ? 'Agent profile updated'
          : 'Agent profile updated; harness execution is coming soon'
      )
    } catch (error) {
      const message = profileFailureMessage(error)
      if (!message) throw error
      session.flash('error', message)
      return response.redirect().back()
    }
    return response.redirect().toRoute('dashboard.agents.index')
  }

  async setDefault({ params, response, session }: HttpContext) {
    try {
      await new AgentProfilesService().setDefault(params.id)
    } catch (error) {
      const message = profileFailureMessage(error)
      if (!message) throw error
      session.flash('error', message)
      return response.redirect().back()
    }
    session.flash('success', 'Default agent updated')
    return response.redirect().toRoute('dashboard.agents.index')
  }

  async destroy({ params, response, session }: HttpContext) {
    try {
      await new AgentProfilesService().remove(params.id)
    } catch (error) {
      const message = profileFailureMessage(error)
      if (!message) throw error
      session.flash('error', message)
      return response.redirect().back()
    }
    session.flash('success', 'Agent profile removed')
    return response.redirect().toRoute('dashboard.agents.index')
  }

  async testConnection({ request, response }: HttpContext) {
    let payload
    try {
      payload = await request.validateUsing(testAgentProfileConnectionValidator)
    } catch (error) {
      if (!(error instanceof vineErrors.E_VALIDATION_ERROR)) throw error
      return response.unprocessableEntity({ errors: error.messages })
    }
    try {
      await new AgentProfileConnectionService().verify(
        payload.agentId,
        payload.provider,
        payload.apiKey
      )
      return response.ok({ verified: true })
    } catch (error) {
      if (error instanceof AgentProfileConnectionError) {
        return response.unprocessableEntity({
          errors: ['We could not verify that provider key. Check the key and try again.'],
        })
      }
      throw error
    }
  }

  async testSavedConnection({ params, response }: HttpContext) {
    try {
      await new AgentProfilesService().verifySavedConnection(params.id)
      return response.ok({ verified: true })
    } catch (error) {
      if (error instanceof AgentProfileConnectionError) {
        return response.unprocessableEntity({
          errors: [
            'We could not verify the saved provider connection. Replace the key and try again.',
          ],
        })
      }
      if (error instanceof AgentCredentialEncryptionError) {
        return response.unprocessableEntity({ errors: [error.message] })
      }
      throw error
    }
  }
}
