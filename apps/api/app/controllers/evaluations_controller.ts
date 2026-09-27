import type { HttpContext } from '@adonisjs/core/http'
import logger from '@adonisjs/core/services/logger'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationRun from '#models/evaluation_run'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import CreateEvaluationService from '#services/create_evaluation_service'
import DispatchEvaluationService from '#services/dispatch_evaluation_service'
import { createEvaluationValidator } from '#validators/evaluation'
import { errors as vineErrors } from '@vinejs/vine'
import type { CreateEvaluationRequest, EvaluationStatus } from '@api-agent-inspector/shared'
import { type DateTime } from 'luxon'

type EvaluationStatusDisplay =
  'Queued' | 'Provisioning' | 'Running' | 'Grading' | 'Completed' | 'Failed' | 'Cancelled'

const evaluationStatusLabels: Record<EvaluationStatus, EvaluationStatusDisplay> = {
  queued: 'Queued',
  provisioning: 'Provisioning',
  running: 'Running',
  grading: 'Grading',
  collecting_evidence: 'Grading',
  completed: 'Completed',
  failed: 'Failed',
  timed_out: 'Failed',
  cancelled: 'Cancelled',
}

function formatDuration(start: DateTime, end: DateTime) {
  const seconds = Math.max(0, Math.round(end.diff(start).as('seconds')))
  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = seconds % 60

  if (minutes === 0) return `${remainingSeconds}s`
  return `${minutes}m ${String(remainingSeconds).padStart(2, '0')}s`
}

function formatEvaluationStatus(status: EvaluationStatus): EvaluationStatusDisplay {
  return evaluationStatusLabels[status]
}

function asArray(value: unknown) {
  if (Array.isArray(value)) return value
  if (value === undefined || value === null) return []
  return [value]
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
    const api = await Api.query().orderBy('id', 'desc').first()
    const evaluations = await Evaluation.query().orderBy('id', 'desc').limit(10)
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
        status: formatEvaluationStatus(evaluation.status as EvaluationStatus),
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
    const data = request.all()
    const payload = await createEvaluationValidator.validate({
      ...data,
      agentIds: asArray(data.agentIds),
      areaIds: asArray(data.areaIds),
    })
    const { evaluation, runs } = await new CreateEvaluationService().handle(payload, auth.user!.id)

    try {
      await new DispatchEvaluationService().handle(evaluation, runs)
    } catch (error) {
      logger.error(
        { error },
        `failed to dispatch evaluation ${evaluation.publicId} to the dispatch worker`
      )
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
    const { evaluation, runs } = await new CreateEvaluationService().handle(payload, auth.user!.id)

    try {
      await new DispatchEvaluationService().handle(evaluation, runs)
    } catch (error) {
      logger.error(
        { error },
        `failed to dispatch evaluation ${evaluation.publicId} to the dispatch worker`
      )

      return response.status(502).json({
        errors: [
          {
            message:
              'Evaluation created, but the dispatch worker could not be reached. It can be redispatched later.',
          },
        ],
      })
    }

    const statusHistory = await EvaluationStatusHistory.query()
      .where('evaluationId', evaluation.id)
      .orderBy('createdAt', 'asc')

    const runIds = runs.map((run) => run.id)
    const runStatusHistory = runIds.length
      ? await EvaluationRunStatusHistory.query()
          .whereIn('evaluationRunId', runIds)
          .orderBy('createdAt', 'asc')
      : []
    const historyByRun = new Map<number, EvaluationRunStatusHistory[]>()

    for (const period of runStatusHistory) {
      const periods = historyByRun.get(period.evaluationRunId) ?? []
      periods.push(period)
      historyByRun.set(period.evaluationRunId, periods)
    }

    const serializedRuns = runs.map((run) => {
      return {
        id: run.publicId,
        agentId: run.agentId,
        taskKey: run.taskKey,
        status: run.status,
        createdAt: run.createdAt.toISO(),
        updatedAt: run.updatedAt?.toISO() ?? null,
        statusHistory: (historyByRun.get(run.id) ?? []).map(serializeStatusPeriod),
      }
    })

    return response.accepted({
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
