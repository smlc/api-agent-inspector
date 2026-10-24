import { type DateTime } from 'luxon'
import type { EvaluationStatus } from '@api-agent-inspector/shared'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRun from '#models/evaluation_run'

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

export default class ListRecentEvaluationsService {
  async handle() {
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
        apiId: apiForEvaluation?.publicId ?? null,
        api: apiForEvaluation?.name ?? 'Unknown API',
        status: evaluationStatusLabels[evaluation.status as EvaluationStatus],
        score: null,
        tasks: `${completedRuns}/${evaluation.runCount} complete`,
        duration: formatDuration(evaluation.createdAt, end),
        when: evaluation.createdAt.toFormat('MMM d, HH:mm'),
      }
    })

    return {
      api: api ? { name: api.name, docsUrl: api.docsUrl } : null,
      recentEvaluations,
    }
  }
}
