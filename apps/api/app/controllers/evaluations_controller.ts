import type { HttpContext } from '@adonisjs/core/http'
import { DateTime } from 'luxon'
import Api from '#models/api'
import { errors as vineErrors } from '@vinejs/vine'
import type { CreateEvaluationRequest } from '@api-agent-inspector/shared'
import { createEvaluationValidator } from '#validators/evaluation'
import EvaluationResponseService from '#services/evaluation_response_service'
import ApiSummaryService from '#services/api_summary_service'
import EvaluationSummaryService from '#services/evaluation_summary_service'
import ListEvaluationsService from '#services/list_evaluations_service'
import ListRecentEvaluationsService from '#services/list_recent_evaluations_service'
import SubmitEvaluationService from '#services/submit_evaluation_service'
import { EvaluationSelectionError } from '#services/create_evaluation_service'
import ApiConnectionService, {
  ApiConnectionUnusableError,
  type CurrentApiConnection,
} from '#services/api_connection_service'
import AgentProfilesService from '#services/agent_profiles_service'

function asArray(value: unknown) {
  if (Array.isArray(value)) return value
  if (value === undefined || value === null) return []
  return [value]
}

export default class EvaluationsController {
  async create({ inertia, request, response }: HttpContext) {
    const [api, profiles] = await Promise.all([
      Api.query().orderBy('id', 'desc').first(),
      new AgentProfilesService().list(),
    ])

    if (!api) {
      return response.redirect().toRoute('dashboard.overview')
    }

    let connection: CurrentApiConnection | null = null
    let connectionIssue: string | null = null
    try {
      connection = await new ApiConnectionService().current(api)
    } catch (error) {
      if (!(error instanceof ApiConnectionUnusableError)) throw error
      connectionIssue = error.message
    }

    return inertia.render('dashboard/evaluations/new', {
      api: { id: api.publicId, name: api.name, docsUrl: api.docsUrl },
      connection: connection
        ? { sandboxHost: connection.sandboxHost, headerNames: connection.headerNames }
        : null,
      connectionIssue,
      profiles,
      csrfToken: request.csrfToken,
    })
  }

  async index({ inertia }: HttpContext) {
    const { apis, evaluations } = await new ListEvaluationsService().handle()

    return inertia.render('dashboard/evaluations/index', { apis, evaluations })
  }

  async overview({ inertia }: HttpContext) {
    const now = DateTime.now()
    const [{ api, recentEvaluations }, evaluationSummary, apiSummary] = await Promise.all([
      new ListRecentEvaluationsService().handle(),
      new EvaluationSummaryService().handle(now),
      new ApiSummaryService().handle(now),
    ])

    return inertia.render('dashboard/overview', {
      api,
      apiSummary,
      evaluationSummary,
      recentEvaluations,
    })
  }

  async store({ auth, request, response, session }: HttpContext) {
    const data = request.all()
    const payload = await createEvaluationValidator.validate({
      ...data,
      agentIds: asArray(data.agentIds),
      areaIds: asArray(data.areaIds),
    })
    let submission: Awaited<ReturnType<SubmitEvaluationService['handle']>>
    try {
      submission = await new SubmitEvaluationService().handle(payload, auth.user!.id)
    } catch (error) {
      if (!(
        error instanceof EvaluationSelectionError || error instanceof ApiConnectionUnusableError
      )) {
        throw error
      }
      session.flash('error', error.message)
      return response.redirect().back()
    }

    if (submission.dispatchError) {
      session.flash(
        'error',
        'Evaluation queued, but the dispatch worker could not be reached. It can be redispatched later.'
      )

      return response.redirect().toRoute('dashboard.overview')
    }

    session.flash('success', 'Evaluation queued')

    return response.redirect().toRoute('dashboard.overview')
  }

  async apiStore({ auth, request, response }: HttpContext) {
    let payload: CreateEvaluationRequest
    try {
      payload = await request.validateUsing(createEvaluationValidator)
    } catch (error) {
      if (error instanceof vineErrors.E_VALIDATION_ERROR) {
        return response.unprocessableEntity({ errors: error.messages })
      }
      throw error
    }
    let submission: Awaited<ReturnType<SubmitEvaluationService['handle']>>
    try {
      submission = await new SubmitEvaluationService().handle(payload, auth.user!.id)
    } catch (error) {
      if (error instanceof ApiConnectionUnusableError) {
        return response.unprocessableEntity({
          errors: [{ field: 'apiId', message: error.message }],
        })
      }
      if (!(error instanceof EvaluationSelectionError)) throw error
      return response.unprocessableEntity({
        errors: [{ field: error.field, message: error.message }],
      })
    }
    const { evaluation, runs, dispatchError } = submission

    if (dispatchError) {
      return response.status(502).json({
        errors: [
          {
            message:
              'Evaluation created, but the dispatch worker could not be reached. It can be redispatched later.',
          },
        ],
      })
    }

    const body = await new EvaluationResponseService().created(evaluation, runs)

    return response.accepted(body)
  }
}
