import config from '@adonisjs/core/services/config'
import logger from '@adonisjs/core/services/logger'
import type { DispatchEvaluationRequest } from '@api-agent-inspector/shared'
import { dispatchRequestPath } from '@api-agent-inspector/shared'
import { DateTime } from 'luxon'
import type Evaluation from '#models/evaluation'
import EvaluationOutbox from '#models/evaluation_outbox'
import type EvaluationRun from '#models/evaluation_run'

export default class DispatchEvaluationService {
  async handle(evaluation: Evaluation, runs: EvaluationRun[], attempt = 1) {
    const payload: DispatchEvaluationRequest = {
      evaluationId: evaluation.publicId,
      runs: runs.map((run) => ({ runId: run.publicId, attempt })),
    }

    const workerUrl = (config.get('dispatch.workerUrl') as string).replace(/\/$/, '')
    const serviceToken = config.get('dispatch.serviceToken') as string

    const response = await fetch(`${workerUrl}${dispatchRequestPath}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${serviceToken}`,
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      throw new Error(
        `dispatch worker rejected evaluation ${evaluation.publicId} with status ${response.status}`
      )
    }

    const outboxRows = await EvaluationOutbox.query().whereIn(
      'runId',
      runs.map((run) => run.id)
    )

    for (const row of outboxRows) {
      row.publishedAt = DateTime.now()
      await row.save()
    }

    logger.info(
      `dispatched evaluation ${evaluation.publicId} with ${payload.runs.length} runs to the dispatch worker`
    )
  }
}
