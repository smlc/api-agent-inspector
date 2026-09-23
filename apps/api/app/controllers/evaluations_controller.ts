import type { HttpContext } from '@adonisjs/core/http'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationRun from '#models/evaluation_run'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import CreateEvaluationService from '#services/create_evaluation_service'
import { createEvaluationValidator } from '#validators/evaluation'
import { type DateTime } from 'luxon'

const evaluationStatusLabels = {
  queued: 'Queued',
  provisioning: 'Provisioning',
  running: 'Running',
  grading: 'Grading',
  collecting_evidence: 'Grading',
  completed: 'Completed',
  failed: 'Failed',
  timed_out: 'Failed',
  cancelled: 'Cancelled',
} as const

function formatDuration(start: DateTime, end: DateTime) {
  const seconds = Math.max(0, Math.round(end.diff(start).as('seconds')))
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  if (minutes === 0) return `${remainingSeconds}s`
  return `${minutes}m ${String(remainingSeconds).padStart(2, '0')}s`
}

function formatEvaluationStatus(status: string) {
  return evaluationStatusLabels[status as keyof typeof evaluationStatusLabels] ?? 'Failed'
}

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

  async overview({ inertia }: HttpContext) {
    const api = await Api.query().orderBy('createdAt', 'desc').first()
    const evaluations = await Evaluation.query().orderBy('createdAt', 'desc').limit(10)
    const evaluationIds = evaluations.map((evaluation) => evaluation.id)
    const runs = evaluationIds.length
      ? await EvaluationRun.query().whereIn('evaluationId', evaluationIds)
      : []
    const runsByEvaluation = new Map<number, EvaluationRun[]>()

    for (const run of runs) {
      const evaluationRuns = runsByEvaluation.get(run.evaluationId) ?? []
      evaluationRuns.push(run)
      runsByEvaluation.set(run.evaluationId, evaluationRuns)
    }

    const apiIds = [...new Set(evaluations.map((evaluation) => evaluation.apiId))]
    const evaluationApis = apiIds.length ? await Api.query().whereIn('id', apiIds) : []
    const apisById = new Map(
      evaluationApis.map((evaluationApi) => [evaluationApi.id, evaluationApi])
    )

    const recentEvaluations = evaluations.map((evaluation) => {
      const evaluationRuns = runsByEvaluation.get(evaluation.id) ?? []
      const completedRuns = evaluationRuns.filter((run) => run.status === 'completed').length
      const apiForEvaluation = apisById.get(evaluation.apiId)
      const end = evaluation.updatedAt ?? evaluation.createdAt

      return {
        id: evaluation.publicId,
        api: apiForEvaluation?.name ?? 'Unknown API',
        status: formatEvaluationStatus(evaluation.status),
        score: null,
        tasks: `${completedRuns}/${evaluation.runCount} complete`,
        duration: formatDuration(evaluation.createdAt, end),
        when: evaluation.createdAt.toFormat('MMM d, HH:mm'),
      }
    })

    return inertia.render('dashboard/overview', {
      api: api ? { name: api.name, docsUrl: api.docsUrl } : null,
      recentEvaluations,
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
