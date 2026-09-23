import type { HttpContext } from '@adonisjs/core/http'
import Api from '#models/api'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import CreateEvaluationService from '#services/create_evaluation_service'
import { createEvaluationValidator } from '#validators/evaluation'

function serializeStatusPeriod(period: EvaluationStatusHistory | EvaluationRunStatusHistory) {
  return {
    status: period.status,
    createdAt: period.createdAt.toISO(),
    updatedAt: period.updatedAt?.toISO() ?? null,
    endedAt: period.endedAt?.toISO() ?? null,
    durationMs: period.durationMs,
  }
}

export default class EvaluationsController {
  async create({ inertia, request, response }: HttpContext) {
    const api = await Api.query().orderBy('id', 'desc').first()

    if (!api) {
      return response.redirect().toRoute('dashboard.overview')
    }

    return inertia.render('dashboard/evaluations/new', {
      api: { id: api.publicId, name: api.name, docsUrl: api.docsUrl },
      csrfToken: request.csrfToken,
    })
  }

  async store({ auth, request, response, session }: HttpContext) {
    const payload = await request.validateUsing(createEvaluationValidator)
    await new CreateEvaluationService().handle(payload, auth.user!.id)

    session.flash('evaluationCreated', 'Evaluation queued')

    return response.redirect().toRoute('dashboard.overview')
  }

  async apiStore({ auth, request, response }: HttpContext) {
    const payload = await request.validateUsing(createEvaluationValidator)
    const { evaluation, runs } = await new CreateEvaluationService().handle(payload, auth.user!.id)
    const statusHistory = await EvaluationStatusHistory.query()
      .where('evaluationId', evaluation.id)
      .orderBy('createdAt', 'asc')

    const serializedRuns = await Promise.all(
      runs.map(async (run) => {
        const runStatusHistory = await EvaluationRunStatusHistory.query()
          .where('evaluationRunId', run.id)
          .orderBy('createdAt', 'asc')

        return {
          id: run.publicId,
          agentId: run.agentId,
          taskKey: run.taskKey,
          status: run.status,
          createdAt: run.createdAt.toISO(),
          updatedAt: run.updatedAt?.toISO() ?? null,
          statusHistory: runStatusHistory.map(serializeStatusPeriod),
        }
      })
    )

    return response.created({
      id: evaluation.publicId,
      status: evaluation.status,
      createdAt: evaluation.createdAt.toISO(),
      updatedAt: evaluation.updatedAt?.toISO() ?? null,
      statusHistory: statusHistory.map(serializeStatusPeriod),
      runCount: evaluation.runCount,
      runs: serializedRuns,
    })
  }
}
