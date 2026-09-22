import type { EvaluationStatus } from '@api-agent-inspector/shared'
import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import type Evaluation from '#models/evaluation'
import EvaluationStatusHistory from '#models/evaluation_status_history'

export default class TransitionEvaluationStatusService {
  async handle(evaluation: Evaluation, status: EvaluationStatus) {
    const trx = await db.transaction()

    try {
      const currentPeriod = await EvaluationStatusHistory.query({ client: trx })
        .where('evaluationId', evaluation.id)
        .whereNull('endedAt')
        .orderBy('createdAt', 'desc')
        .first()

      if (currentPeriod?.status === status) {
        await trx.commit()
        return currentPeriod
      }

      const now = DateTime.now()

      if (currentPeriod) {
        currentPeriod.endedAt = now
        currentPeriod.durationMs = Math.round(now.diff(currentPeriod.createdAt).as('milliseconds'))
        await currentPeriod.useTransaction(trx).save()
      }

      evaluation.status = status
      await evaluation.useTransaction(trx).save()

      const nextPeriod = await EvaluationStatusHistory.create(
        {
          evaluationId: evaluation.id,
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
