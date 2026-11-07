import { nanoid } from 'nanoid'
import { DateTime } from 'luxon'
import logger from '@adonisjs/core/services/logger'
import type {
  CreateEvaluationRequest,
  AgentProfileSnapshot,
  EvaluationAreaId,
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
import AgentProfile from '#models/agent_profile'
import { TenantContext } from '#services/tenant_context'
import { findAgentProfileOption, isRunnableHarness } from '#services/agent_profile_catalog'
import ApiConnectionService, { ApiConnectionRequiredError } from '#services/api_connection_service'

export class EvaluationSelectionError extends Error {
  constructor(
    message: string,
    readonly field: 'agentIds' | 'agentProfileIds'
  ) {
    super(message)
    this.name = 'EvaluationSelectionError'
  }
}

const taskKeysByArea: Record<EvaluationAreaId, string[]> = {
  core: ['core.create-resource'],
  sdk: ['sdk.install-and-use'],
  errors: ['errors.handle-failure'],
  webhooks: ['webhooks.handle-event'],
}

const defaultGraderId = 'builtin.api-readiness'
const agentProfileCredentialLifetimeMs = 365 * 24 * 60 * 60 * 1000

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: 'control-plane',
    owner: 'platform',
  }
}

export default class CreateEvaluationService {
  constructor(
    private readonly isHarnessRunnable: (agentId: string) => boolean = isRunnableHarness
  ) {}

  async handle(payload: CreateEvaluationRequest, userId: number) {
    const api = await Api.findByOrFail('publicId', payload.apiId)
    const committed = await db.transaction(async (trx) => {
      await AgentProfile.lockTenantForProfileWrites(trx)
      const connection = await new ApiConnectionService().current(api, trx)
      if (!connection) {
        throw new ApiConnectionRequiredError()
      }
      const agentProfiles = payload.agentProfileIds
        ? await AgentProfile.query({ client: trx }).whereIn('publicId', payload.agentProfileIds)
        : []
      if (payload.agentProfileIds && agentProfiles.length !== payload.agentProfileIds.length) {
        throw new EvaluationSelectionError(
          'One or more selected agent profiles are unavailable',
          'agentProfileIds'
        )
      }
      if (agentProfiles.some((profile) => profile.connectionStatus !== 'verified')) {
        throw new EvaluationSelectionError(
          'Verify the provider connection for the selected agent profile before starting an evaluation',
          'agentProfileIds'
        )
      }
      const configuredAgentIds = agentProfiles.map((profile) => profile.agentId)
      if (new Set(configuredAgentIds).size !== configuredAgentIds.length) {
        throw new EvaluationSelectionError(
          'Only one profile per harness can be selected in an evaluation',
          'agentProfileIds'
        )
      }
      if (
        agentProfiles.length > 0 &&
        (configuredAgentIds.length !== payload.agentIds.length ||
          configuredAgentIds.some((agentId) => !payload.agentIds.includes(agentId)))
      ) {
        throw new EvaluationSelectionError(
          'Selected agent profiles do not match the requested agents',
          'agentProfileIds'
        )
      }
      const effectiveAgentIds = agentProfiles.length > 0 ? configuredAgentIds : payload.agentIds
      const unavailableAgentIds = effectiveAgentIds.filter(
        (agentId) => !this.isHarnessRunnable(agentId)
      )
      if (unavailableAgentIds.length > 0) {
        throw new EvaluationSelectionError(
          `Agent harness is not available for evaluation: ${unavailableAgentIds.join(', ')}`,
          'agentIds'
        )
      }
      const taskKeys = [...new Set(payload.areaIds.flatMap((areaId) => taskKeysByArea[areaId]))]

      const tasks: EvaluationTaskSnapshot[] = taskKeys.map((key) => ({
        key,
        definition: pin(`${key}-v1`),
        grader: { id: defaultGraderId, version: pin('1.0.0') },
      }))

      const tenantId = TenantContext.getIdOrFail()
      const evaluationPublicId = `eval_${nanoid(15)}`
      const plannedRuns = effectiveAgentIds.flatMap((agentId) =>
        tasks.map((task) => ({
          agentId,
          taskKey: task.key,
          publicId: `run_${nanoid(15)}`,
        }))
      )

      const issuedAt = new Date()
      const profileByAgentId = new Map(agentProfiles.map((profile) => [profile.agentId, profile]))
      const credentialProvisioning: EvaluationCredentialProvisioning[] = plannedRuns.flatMap(
        (run) => {
          const entries: EvaluationCredentialProvisioning[] = connection.headerNames.map(
            (headerName) => ({
              authMethod: payload.authentication.method,
              source: 'api_connection',
              credentialRef: connection.reference.credentialRef,
              scope: { tenantId, evaluationId: evaluationPublicId, runId: run.publicId },
              lifetime: { issuedAt: issuedAt.toISOString() },
              revocation: { revocable: false },
              audit: { auditId: `api_connection_${run.publicId}_${headerName.toLowerCase()}` },
              injection: {
                kind: 'outbound_header',
                host: connection.sandboxHost.toLowerCase(),
                header: headerName,
              },
            })
          )
          const profile = profileByAgentId.get(run.agentId)
          if (profile) {
            const option = findAgentProfileOption(profile.agentId, profile.provider)
            if (!option) throw new Error('Agent profile configuration is unsupported')
            const profileExpiresAt = new Date(issuedAt.getTime() + agentProfileCredentialLifetimeMs)
            entries.push({
              authMethod: option.authMethod,
              source: 'agent_profile',
              credentialRef: profile.credentialRef,
              scope: { tenantId, evaluationId: evaluationPublicId, runId: run.publicId },
              lifetime: {
                issuedAt: issuedAt.toISOString(),
                expiresAt: profileExpiresAt.toISOString(),
              },
              revocation: { revocable: false },
              audit: { auditId: `agent-profile-${profile.publicId}-${run.publicId}` },
              injection: {
                kind: 'outbound_header',
                host: option.apiHost,
                header: option.apiHeader,
                ...(option.apiPrefix ? { prefix: option.apiPrefix } : {}),
              },
            })
          }
          return entries
        }
      )

      const configurationSnapshot: EvaluationConfigurationSnapshot =
        normalizeEvaluationConfigurationSnapshot({
          apiId: api.publicId,
          agentIds: effectiveAgentIds,
          ...(agentProfiles.length === 0
            ? {}
            : {
                agentProfiles: agentProfiles.map((profile): AgentProfileSnapshot => ({
                  profileId: profile.publicId,
                  agentId: profile.agentId,
                  provider: profile.provider,
                  model: profile.model,
                  reasoningEffort: profile.reasoningEffort ?? 'medium',
                  credentialRef: profile.credentialRef,
                })),
              }),
          areaIds: payload.areaIds,
          authentication: { method: payload.authentication.method },
          apiConnection: connection.reference,
          sandbox: { url: connection.sandboxUrl },
          webhook: payload.webhook ?? null,
          scenario: payload.scenario ?? null,
          shared: payload.shared,
          tasks,
          credentialProvisioning,
        })

      const evaluation = await Evaluation.create(
        {
          publicId: evaluationPublicId,
          apiId: api.id,
          createdByUserId: userId,
          status: 'queued',
          configurationSnapshot,
          apiConnectionRef: connection.reference.credentialRef,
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

      for (const profile of agentProfiles) {
        profile.lastUsedAt = DateTime.now()
        await profile.useTransaction(trx).save()
      }

      return { evaluation, runs }
    })

    logger.info(
      { evaluationId: committed.evaluation.publicId, runCount: committed.runs.length },
      'evaluation.created'
    )

    return committed
  }
}
