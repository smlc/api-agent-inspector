import type { EvaluationRunStatus } from '@api-agent-inspector/shared'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import EvaluationRun from '#models/evaluation_run'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'

export default class TransitionEvaluationRunStatusService {
  async handle(run: EvaluationRun, status: EvaluationRunStatus) {
    const trx = await db.transaction()

    try {
      const lockedRun = await EvaluationRun.query({ client: trx })
        .where('id', run.id)
        .forUpdate()
        .firstOrFail()

      const currentPeriod = await EvaluationRunStatusHistory.query({ client: trx })
        .where('evaluationRunId', run.id)
        .whereNull('endedAt')
        .orderBy('createdAt', 'desc')
        .first()

      if (currentPeriod?.status === status) {
        run.status = status
        await trx.commit()
        return currentPeriod
      }

      const now = DateTime.now()

      if (currentPeriod) {
        currentPeriod.endedAt = now
        currentPeriod.durationMs = Math.round(now.diff(currentPeriod.createdAt).as('milliseconds'))
        await currentPeriod.useTransaction(trx).save()
      }

      lockedRun.status = status
      await lockedRun.useTransaction(trx).save()
      run.status = status

      const nextPeriod = await EvaluationRunStatusHistory.create(
        {
          evaluationRunId: run.id,
          status,
          endedAt: null,
          durationMs: null,
        },
        { client: trx }
      )

      await trx.commit()
      return nextPeriod
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }
}
