import { DateTime } from 'luxon'
import { nanoid } from 'nanoid'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import {
  decryptSecret,
  encryptSecret,
  type EncryptedSecretEnvelope,
} from '@api-agent-inspector/credential-crypto'
import { activeEvaluationStatuses, PROVIDER_CATALOG_CONFIGS } from '@api-agent-inspector/shared'
import AgentProfile from '#models/agent_profile'
import AgentProfileCredential from '#models/agent_profile_credential'
import Evaluation from '#models/evaluation'
import AgentProfileConnectionService, {
  AgentProfileConnectionError,
} from '#services/agent_profile_connection_service'
import { findAgentProfileOption } from '#services/agent_profile_catalog'
import OpenRouterModelCatalogService from '#services/openrouter_model_catalog_service'
import { loadCredentialKeyring } from '#services/credential_keyring'
import { TenantContext } from '#services/tenant_context'
import type { AgentModelProviderId, EvaluationAgentId } from '@api-agent-inspector/shared'

export interface SaveAgentProfileInput {
  name: string
  agentId: EvaluationAgentId
  provider: AgentModelProviderId
  model: string
  reasoningEffort: string
  apiKey?: string
  isDefault: boolean
}

export class AgentProfileValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AgentProfileValidationError'
  }
}

export class AgentProfileInUseError extends Error {
  constructor(
    message = 'This profile is selected by an active evaluation and cannot be removed yet'
  ) {
    super(message)
    this.name = 'AgentProfileInUseError'
  }
}

export class AgentCredentialEncryptionError extends Error {
  constructor() {
    super('Secure agent credential storage is not configured')
    this.name = 'AgentCredentialEncryptionError'
  }
}

export default class AgentProfilesService {
  constructor(
    private connections?: AgentProfileConnectionService,
    private catalogs?: OpenRouterModelCatalogService
  ) {}

  isCredentialStorageReady() {
    return loadCredentialKeyring() !== null
  }

  async list() {
    const profiles = await AgentProfile.query()
      .orderBy('isDefault', 'desc')
      .orderBy('createdAt', 'asc')
    const credentialStorageReady = this.isCredentialStorageReady()
    return profiles.map((profile) => this.toView(profile, credentialStorageReady))
  }

  async find(publicId: string) {
    const profile = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    return this.toView(profile, this.isCredentialStorageReady())
  }

  async create(input: SaveAgentProfileInput) {
    const option = await this.validateConfiguration(input)
    if (input.isDefault && !option.runnable) {
      throw new AgentProfileValidationError('Only an available harness can be the default profile')
    }
    if (!input.apiKey) throw new AgentProfileValidationError('An API key is required')
    await this.connectionService.verify(input.agentId, input.provider, input.apiKey)
    const credentialRef = `agentcred_${nanoid(15)}`
    const keySuffix = input.apiKey.slice(-4)
    const envelope = await encryptSecret(input.apiKey, this.keyring(), {
      tenantId: TenantContext.getIdOrFail(),
      credentialRef,
    })

    const profile = await db.transaction(async (trx) => {
      await AgentProfile.lockTenantForProfileWrites(trx)
      if (input.isDefault) await AgentProfile.query({ client: trx }).update({ isDefault: false })
      const created = await AgentProfile.create(
        {
          name: input.name.trim(),
          agentId: input.agentId,
          provider: input.provider,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          credentialRef,
          keySuffix,
          isDefault: input.isDefault,
          connectionStatus: 'verified',
          connectionVerifiedAt: DateTime.now(),
          lastUsedAt: null,
        },
        { client: trx }
      )
      await AgentProfileCredential.create(
        {
          agentProfileId: created.id,
          encryptedSecret: JSON.stringify(envelope),
        },
        { client: trx }
      )
      return created
    })
    return this.toView(profile, this.isCredentialStorageReady())
  }

  async update(publicId: string, input: SaveAgentProfileInput) {
    const existing = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    const option = await this.validateConfiguration(input, existing)
    if (input.isDefault && !option.runnable) {
      throw new AgentProfileValidationError('Only an available harness can be the default profile')
    }
    if (existing.provider !== input.provider && !input.apiKey) {
      throw new AgentProfileValidationError(
        'A new provider API key is required when changing providers'
      )
    }
    let envelope: string | undefined

    if (input.apiKey) {
      await this.connectionService.verify(input.agentId, input.provider, input.apiKey)
      envelope = JSON.stringify(
        await encryptSecret(input.apiKey, this.keyring(), {
          tenantId: existing.tenantId,
          credentialRef: existing.credentialRef,
        })
      )
    }

    const profile = await db.transaction(async (trx) => {
      await AgentProfile.lockTenantForProfileWrites(trx)
      const current = await AgentProfile.query({ client: trx })
        .where('publicId', publicId)
        .firstOrFail()
      if (input.apiKey && (await this.isProfileInUse(current, trx))) {
        throw new AgentProfileInUseError(
          'A provider key cannot be replaced while an evaluation using this profile is active'
        )
      }
      if (input.isDefault) await AgentProfile.query({ client: trx }).update({ isDefault: false })
      await current
        .useTransaction(trx)
        .merge({
          name: input.name.trim(),
          agentId: input.agentId,
          provider: input.provider,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          isDefault: input.isDefault,
          ...(input.apiKey
            ? {
                connectionStatus: 'verified' as const,
                connectionVerifiedAt: DateTime.now(),
                keySuffix: input.apiKey.slice(-4),
              }
            : {}),
        })
        .save()

      if (envelope) {
        const credential = await AgentProfileCredential.query({ client: trx })
          .where('agentProfileId', current.id)
          .firstOrFail()
        credential.encryptedSecret = envelope
        await credential.useTransaction(trx).save()
      }
      return current
    })
    return this.toView(profile, this.isCredentialStorageReady())
  }

  async setDefault(publicId: string) {
    await db.transaction(async (trx) => {
      await AgentProfile.lockTenantForProfileWrites(trx)
      const profile = await AgentProfile.query({ client: trx })
        .where('publicId', publicId)
        .firstOrFail()
      const option = findAgentProfileOption(profile.agentId, profile.provider)
      if (!option?.runnable) {
        throw new AgentProfileValidationError(
          'Only an available harness can be the default profile'
        )
      }
      if (profile.connectionStatus !== 'verified') {
        throw new AgentProfileValidationError(
          'Verify the provider connection before making this profile the default'
        )
      }
      await AgentProfile.query({ client: trx }).update({ isDefault: false })
      profile.isDefault = true
      await profile.useTransaction(trx).save()
    })
  }

  async verifySavedConnection(publicId: string) {
    const profile = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    const credential = await AgentProfileCredential.query()
      .where('agentProfileId', profile.id)
      .firstOrFail()
    const envelope = JSON.parse(credential.encryptedSecret) as EncryptedSecretEnvelope
    const keyring = this.keyring()

    let apiKey: string
    try {
      apiKey = await decryptSecret(envelope, keyring, {
        tenantId: profile.tenantId,
        credentialRef: profile.credentialRef,
      })
    } catch {
      await this.recordConnection(publicId, credential.encryptedSecret, false)
      throw new AgentProfileConnectionError()
    }
    try {
      await this.connectionService.verify(profile.agentId, profile.provider, apiKey)
    } catch (error) {
      if (error instanceof AgentProfileConnectionError) {
        await this.recordConnection(publicId, credential.encryptedSecret, false)
      }
      throw error
    }
    await this.recordConnection(publicId, credential.encryptedSecret, true)
  }

  async remove(publicId: string) {
    await db.transaction(async (trx) => {
      await AgentProfile.lockTenantForProfileWrites(trx)
      const profile = await AgentProfile.query({ client: trx })
        .where('publicId', publicId)
        .firstOrFail()
      if (await this.isProfileInUse(profile, trx)) throw new AgentProfileInUseError()
      await profile.useTransaction(trx).delete()
    })
  }

  private get connectionService() {
    return this.connections ?? new AgentProfileConnectionService()
  }

  private async recordConnection(publicId: string, checkedSecret: string, verified: boolean) {
    await db.transaction(async (trx) => {
      await AgentProfile.lockTenantForProfileWrites(trx)
      const profile = await AgentProfile.query({ client: trx })
        .where('publicId', publicId)
        .firstOrFail()
      const credential = await AgentProfileCredential.query({ client: trx })
        .where('agentProfileId', profile.id)
        .firstOrFail()
      if (credential.encryptedSecret !== checkedSecret) return

      profile.connectionStatus = verified ? 'verified' : 'failed'
      if (verified) profile.connectionVerifiedAt = DateTime.now()
      await profile.useTransaction(trx).save()
    })
  }

  private async isProfileInUse(profile: AgentProfile, client: TransactionClientContract) {
    const evaluations = await Evaluation.query({ client }).whereIn('status', [
      ...activeEvaluationStatuses,
    ])
    return evaluations.some((evaluation) => {
      const snapshot =
        typeof evaluation.configurationSnapshot === 'string'
          ? JSON.parse(evaluation.configurationSnapshot)
          : evaluation.configurationSnapshot
      return snapshot.agentProfiles?.some(
        (agentProfile: { profileId?: string; credentialRef?: string }) =>
          agentProfile.profileId === profile.publicId ||
          agentProfile.credentialRef === profile.credentialRef
      )
    })
  }

  private get catalogService() {
    return this.catalogs ?? new OpenRouterModelCatalogService()
  }

  private async validateConfiguration(input: SaveAgentProfileInput, existing?: AgentProfile) {
    const option = findAgentProfileOption(input.agentId, input.provider)
    if (!option) {
      throw new AgentProfileValidationError(
        'The selected harness, provider, model, or reasoning option is unsupported'
      )
    }

    let catalogModels: { id: string; reasoningEfforts: string[] }[] = []
    try {
      const catalog = await this.catalogService.getCatalog(input.provider, {
        agentId: input.agentId,
      })
      catalogModels = catalog.models
    } catch {
      catalogModels = []
    }

    const config = PROVIDER_CATALOG_CONFIGS[input.provider]
    const curated = config?.curatedModels ?? []
    const legacy: Record<string, string[]> = {
      openai: ['gpt-5'],
      anthropic: ['claude-sonnet-4-20250514'],
      google: ['gemini-2.5-pro'],
    }
    const allowed = new Set<string>([
      ...catalogModels.map((model) => model.id),
      ...curated.map((model) => model.id),
      ...(legacy[input.provider] ?? []),
      ...(existing && existing.provider === input.provider && existing.agentId === input.agentId
        ? [existing.model]
        : []),
    ])

    if (!allowed.has(input.model)) {
      throw new AgentProfileValidationError(
        'The selected harness, provider, model, or reasoning option is unsupported'
      )
    }

    const chosen =
      catalogModels.find((model) => model.id === input.model) ??
      curated.find((model) => model.id === input.model)
    const allowedEfforts = new Set([
      ...option.reasoningEfforts,
      ...(chosen ? chosen.reasoningEfforts : []),
    ])
    if (!allowedEfforts.has(input.reasoningEffort)) {
      throw new AgentProfileValidationError(
        'The selected harness, provider, model, or reasoning option is unsupported'
      )
    }
    return option
  }

  private keyring() {
    const keyring = loadCredentialKeyring()
    if (!keyring) throw new AgentCredentialEncryptionError()
    return keyring
  }

  private toView(profile: AgentProfile, credentialStorageReady: boolean) {
    const option = findAgentProfileOption(profile.agentId, profile.provider)
    const curated = PROVIDER_CATALOG_CONFIGS[
      profile.provider as AgentModelProviderId
    ]?.curatedModels.find((model) => model.id === profile.model)
    return {
      id: profile.publicId,
      name: profile.name,
      agentId: profile.agentId,
      agentName: option?.agentName ?? profile.agentId,
      vendor: option?.vendor ?? profile.provider,
      harnessAvailable: option?.runnable ?? false,
      provider: profile.provider,
      providerName: option?.providerName ?? profile.provider,
      model: profile.model,
      modelName:
        curated?.displayName ??
        (option?.model === profile.model ? option.modelName : profile.model),
      reasoningEffort: profile.reasoningEffort ?? 'medium',
      keySuffix: profile.keySuffix,
      isDefault: profile.isDefault,
      status:
        profile.connectionStatus === 'verified' && credentialStorageReady
          ? ('ready' as const)
          : ('needs_setup' as const),
      lastUsedAt: profile.lastUsedAt?.toISO() ?? null,
      connectionVerifiedAt: profile.connectionVerifiedAt?.toISO() ?? null,
    }
  }
}
