import { nanoid } from 'nanoid'
import logger from '@adonisjs/core/services/logger'
import type {
  CreateEvaluationRequest,
  CredentialInjectionTarget,
  EvaluationAreaId,
  EvaluationAuthMethod,
  EvaluationConfigurationSnapshot,
  EvaluationCredentialProvisioning,
  EvaluationTaskSnapshot,
  ImmutableVersionPin,
} from '@api-agent-inspector/shared'
import { normalizeEvaluationConfigurationSnapshot } from '@api-agent-inspector/shared'
import db from '@adonisjs/lucid/services/db'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationOutbox from '#models/evaluation_outbox'
import EvaluationRun from '#models/evaluation_run'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import { TenantContext } from '#services/tenant_context'

const taskKeysByArea: Record<EvaluationAreaId, string[]> = {
  core: ['core.create-resource'],
  sdk: ['sdk.install-and-use'],
  errors: ['errors.handle-failure'],
  webhooks: ['webhooks.handle-event'],
}

const defaultGraderId = 'builtin.api-readiness'
const credentialLifetimeMs = 15 * 60 * 1000

const outboundHeaderByAuthMethod: Record<
  EvaluationAuthMethod,
  { header: string; prefix?: string }
> = {
  bearer_token: { header: 'authorization', prefix: 'Bearer ' },
  api_key: { header: 'x-api-key' },
  basic_auth: { header: 'authorization', prefix: 'Basic ' },
}

function outboundHeaderInjection(
  authMethod: EvaluationAuthMethod,
  sandboxUrl: string
): CredentialInjectionTarget {
  const { header, prefix } = outboundHeaderByAuthMethod[authMethod]
  return {
    kind: 'outbound_header',
    host: new URL(sandboxUrl).host.toLowerCase(),
    header,
    ...(prefix === undefined ? {} : { prefix }),
  }
}

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: 'control-plane',
    owner: 'platform',
  }
}

export default class CreateEvaluationService {
  async handle(payload: CreateEvaluationRequest, userId: number) {
    const api = await Api.findByOrFail('publicId', payload.apiId)
    const taskKeys = [...new Set(payload.areaIds.flatMap((areaId) => taskKeysByArea[areaId]))]

    const tasks: EvaluationTaskSnapshot[] = taskKeys.map((key) => ({
      key,
      definition: pin(`${key}-v1`),
      grader: { id: defaultGraderId, version: pin('1.0.0') },
    }))

    const tenantId = TenantContext.getIdOrFail()
    const evaluationPublicId = `eval_${nanoid(15)}`
    const plannedRuns = payload.agentIds.flatMap((agentId) =>
      tasks.map((task) => ({
        agentId,
        taskKey: task.key,
        publicId: `run_${nanoid(15)}`,
      }))
    )

    const issuedAt = new Date()
    const expiresAt = new Date(issuedAt.getTime() + credentialLifetimeMs)
    const credentialProvisioning: EvaluationCredentialProvisioning[] = plannedRuns.map((run) => ({
      authMethod: payload.authentication.method,
      source: 'mock',
      credentialRef: `credref_${run.publicId}`,
      scope: { tenantId, evaluationId: evaluationPublicId, runId: run.publicId },
      lifetime: { issuedAt: issuedAt.toISOString(), expiresAt: expiresAt.toISOString() },
      revocation: { revocable: true, revocationRef: `revoke_${run.publicId}` },
      audit: { auditId: `audit_${run.publicId}` },
      injection: outboundHeaderInjection(payload.authentication.method, payload.sandbox.url),
    }))

    const configurationSnapshot: EvaluationConfigurationSnapshot =
      normalizeEvaluationConfigurationSnapshot({
        apiId: api.publicId,
        agentIds: payload.agentIds,
        areaIds: payload.areaIds,
        authentication: { method: payload.authentication.method },
        sandbox: { url: payload.sandbox.url },
        webhook: payload.webhook ?? null,
        scenario: payload.scenario ?? null,
        shared: payload.shared,
        tasks,
        credentialProvisioning,
      })

    const trx = await db.transaction()

    try {
      const evaluation = await Evaluation.create(
        {
          publicId: evaluationPublicId,
          apiId: api.id,
          createdByUserId: userId,
          status: 'queued',
          configurationSnapshot,
          runCount: plannedRuns.length,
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

      for (const planned of plannedRuns) {
        const run = await EvaluationRun.create(
          {
            evaluationId: evaluation.id,
            publicId: planned.publicId,
            agentId: planned.agentId,
            taskKey: planned.taskKey,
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

      await trx.commit()

      logger.info(
        { evaluationId: evaluation.publicId, runCount: runs.length },
        'evaluation.created'
      )

      return { evaluation, runs }
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }
}
