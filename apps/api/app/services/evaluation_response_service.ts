import type Evaluation from '#models/evaluation'
import type EvaluationRun from '#models/evaluation_run'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'

function serializeStatusPeriod(period: EvaluationStatusHistory | EvaluationRunStatusHistory) {
  return {
    status: period.status,
    createdAt: period.createdAt.toISO(),
    updatedAt: period.updatedAt?.toISO() ?? null,
    endedAt: period.endedAt?.toISO() ?? null,
    durationMs: period.durationMs,
  }
}

export default class EvaluationResponseService {
  async created(evaluation: Evaluation, runs: EvaluationRun[]) {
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

    return {
      id: evaluation.publicId,
      status: evaluation.status,
      createdAt: evaluation.createdAt.toISO(),
      updatedAt: evaluation.updatedAt?.toISO() ?? null,
      statusHistory: statusHistory.map(serializeStatusPeriod),
      runCount: evaluation.runCount,
      runs: serializedRuns,
    }
  }
}
