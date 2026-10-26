import config from '@adonisjs/core/services/config'
import logger from '@adonisjs/core/services/logger'
import app from '@adonisjs/core/services/app'
import type { DispatchEvaluationRequest } from '@api-agent-inspector/shared'
import { dispatchRequestPath } from '@api-agent-inspector/shared'
import { DateTime } from 'luxon'
import type Evaluation from '#models/evaluation'
import EvaluationOutbox from '#models/evaluation_outbox'
import type EvaluationRun from '#models/evaluation_run'
import { OutboundHttpClient, type OutboundHttpResponse } from '#clients/outbound_http_client'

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
    const evaluationId = evaluation.publicId

    logger.info({ evaluationId, runCount: payload.runs.length }, 'evaluation.dispatch.requested')

    let response: OutboundHttpResponse
    try {
      response = await httpClient.request({
        url: `${workerUrl}${dispatchRequestPath}`,
        method: 'post',
        headers: {
          'content-type': 'application/json',
          'authorization': `Bearer ${serviceToken}`,
        },
        json: payload,
      })
    } catch (error) {
      logger.error({ evaluationId, error }, 'evaluation.dispatch.failed')
      throw error
    }

    if (!response.ok) {
      logger.error({ evaluationId, status: response.status }, 'evaluation.dispatch.failed')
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

    logger.info({ evaluationId, runCount: payload.runs.length }, 'evaluation.dispatch.accepted')
  }
}
