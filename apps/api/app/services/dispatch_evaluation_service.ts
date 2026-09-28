import config from '@adonisjs/core/services/config'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import type { DispatchEvaluationRequest } from '@api-agent-inspector/shared'
import { dispatchRequestPath } from '@api-agent-inspector/shared'
import { DateTime } from 'luxon'
import type Evaluation from '#models/evaluation'
import EvaluationOutbox from '#models/evaluation_outbox'
import type EvaluationRun from '#models/evaluation_run'
import { OutboundHttpClient } from '#clients/outbound_http_client'

export default class DispatchEvaluationService {
  constructor(private httpClient?: OutboundHttpClient) {}

  async handle(evaluation: Evaluation, runs: EvaluationRun[], attempt = 1) {
    const httpClient = this.httpClient ?? (await app.container.make(OutboundHttpClient))
    const payload: DispatchEvaluationRequest = {
      evaluationId: evaluation.publicId,
      tenantId: evaluation.tenantId,
      runs: runs.map((run) => ({
        runId: run.publicId,
        runInternalId: run.id,
        attempt,
      })),
    }

    const workerUrl = (config.get('dispatch.workerUrl') as string).replace(/\/$/, '')
    const serviceToken = config.get('dispatch.serviceToken') as string

    const response = await httpClient.request({
      url: `${workerUrl}${dispatchRequestPath}`,
      method: 'post',
      headers: {
        'content-type': 'application/json',
        'authorization': `Bearer ${serviceToken}`,
      },
      json: payload,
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
