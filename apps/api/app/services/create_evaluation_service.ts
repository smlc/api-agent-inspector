import type {
  CreateEvaluationRequest,
  EvaluationAreaId,
  EvaluationConfigurationSnapshot,
} from '@api-agent-inspector/shared'
import db from '@adonisjs/lucid/services/db'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationOutbox from '#models/evaluation_outbox'
import EvaluationRun from '#models/evaluation_run'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'

const taskKeysByArea: Record<EvaluationAreaId, string[]> = {
  core: ['core.create-resource'],
  sdk: ['sdk.install-and-use'],
  errors: ['errors.handle-failure'],
  webhooks: ['webhooks.handle-event'],
}

export default class CreateEvaluationService {
  async handle(payload: CreateEvaluationRequest, userId: number) {
    const api = await Api.findByOrFail('publicId', payload.apiId)
    const taskKeys = [...new Set(payload.areaIds.flatMap((areaId) => taskKeysByArea[areaId]))]

    const configurationSnapshot: EvaluationConfigurationSnapshot = {
      apiId: api.publicId,
      apiVersion: payload.apiVersion,
      agentIds: payload.agentIds,
      areaIds: payload.areaIds,
      taskKeys,
      sdk: payload.sdk,
      authentication: payload.authentication,
      sandbox: payload.sandbox,
      webhook: payload.webhook ?? null,
      scenario: payload.scenario ?? null,
    }

    const trx = await db.transaction()

    try {
      const evaluation = await Evaluation.create(
        {
          apiId: api.id,
          createdByUserId: userId,
          status: 'queued',
          configurationSnapshot,
          runCount: payload.agentIds.length * taskKeys.length,
        },
        { client: trx }
      )

      await EvaluationStatusHistory.create(
        {
          evaluationId: evaluation.id,
          status: 'queued',
          endedAt: null,
          durationMs: null,
        },
        { client: trx }
      )

      const runs: EvaluationRun[] = []

      for (const agentId of payload.agentIds) {
        for (const taskKey of taskKeys) {
          const run = await EvaluationRun.create(
            {
              evaluationId: evaluation.id,
              agentId,
              taskKey,
              status: 'queued',
            },
            { client: trx }
          )

          runs.push(run)

          await EvaluationRunStatusHistory.create(
            {
              evaluationRunId: run.id,
              status: 'queued',
              endedAt: null,
              durationMs: null,
            },
            { client: trx }
          )

          await EvaluationOutbox.create(
            {
              evaluationId: evaluation.id,
              runId: run.id,
              eventType: 'evaluation.run.queued',
              attempt: 1,
              payload: {
                evaluationId: evaluation.publicId,
                runId: run.publicId,
                runInternalId: run.id,
                tenantId: evaluation.tenantId,
                attempt: 1,
              },
            },
            { client: trx }
          )
        }
      }

      await trx.commit()

      return { evaluation, runs }
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }
}
