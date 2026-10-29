import { DateTime } from 'luxon'
import { nanoid } from 'nanoid'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import {
  decryptSecret,
  encryptSecret,
  type EncryptedSecretEnvelope,
} from '@api-agent-inspector/credential-crypto'
import { activeEvaluationStatuses } from '@api-agent-inspector/shared'
import AgentProfile from '#models/agent_profile'
import AgentProfileCredential from '#models/agent_profile_credential'
import Evaluation from '#models/evaluation'
import AgentProfileConnectionService from '#services/agent_profile_connection_service'
import { findAgentProfileOption } from '#services/agent_profile_catalog'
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
  constructor(private connections?: AgentProfileConnectionService) {}

  isCredentialStorageReady() {
    try {
      this.encryptionKey()
      return true
    } catch {
      return false
    }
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
    const option = this.validateConfiguration(input)
    if (input.isDefault && !option.runnable) {
      throw new TypeError('Only an available harness can be the default profile')
    }
    if (!input.apiKey) throw new TypeError('An API key is required')
    await (this.connections ?? new AgentProfileConnectionService()).verify(
      input.agentId,
      input.provider,
      input.apiKey
    )
    const credentialRef = `agentcred_${nanoid(15)}`
    const envelope = await encryptSecret(input.apiKey, this.encryptionKey())
    const trx = await db.transaction()

    try {
      if (input.isDefault) await AgentProfile.query({ client: trx }).update({ isDefault: false })
      const profile = await AgentProfile.create(
        {
          name: input.name.trim(),
          agentId: input.agentId,
          provider: input.provider,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          credentialRef,
          keySuffix: input.apiKey.slice(-4),
          isDefault: input.isDefault,
          connectionVerifiedAt: DateTime.now(),
          lastUsedAt: null,
        },
        { client: trx }
      )
      await AgentProfileCredential.create(
        {
          agentProfileId: profile.id,
          credentialRef,
          encryptedSecret: JSON.stringify(envelope),
        },
        { client: trx }
      )
      await trx.commit()
      return this.toView(profile, this.isCredentialStorageReady())
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  async update(publicId: string, input: SaveAgentProfileInput) {
    const profile = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    const option = this.validateConfiguration(input)
    if (input.isDefault && !option.runnable) {
      throw new TypeError('Only an available harness can be the default profile')
    }
    if (profile.provider !== input.provider && !input.apiKey) {
      throw new TypeError('A new provider API key is required when changing providers')
    }
    if (input.apiKey && (await this.isProfileInUse(profile))) {
      throw new AgentProfileInUseError(
        'A provider key cannot be replaced while an evaluation using this profile is active'
      )
    }
    let envelope: string | undefined

    if (input.apiKey) {
      await (this.connections ?? new AgentProfileConnectionService()).verify(
        input.agentId,
        input.provider,
        input.apiKey
      )
      envelope = JSON.stringify(await encryptSecret(input.apiKey, this.encryptionKey()))
    }

    const trx = await db.transaction()
    try {
      if (input.isDefault) await AgentProfile.query({ client: trx }).update({ isDefault: false })
      await profile
        .useTransaction(trx)
        .merge({
          name: input.name.trim(),
          agentId: input.agentId,
          provider: input.provider,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          isDefault: input.isDefault,
          connectionVerifiedAt: input.apiKey ? DateTime.now() : profile.connectionVerifiedAt,
          ...(input.apiKey ? { keySuffix: input.apiKey.slice(-4) } : {}),
        })
        .save()

      if (envelope) {
        const credential = await AgentProfileCredential.query({ client: trx })
          .where('agentProfileId', profile.id)
          .firstOrFail()
        credential.encryptedSecret = envelope
        await credential.useTransaction(trx).save()
      }
      await trx.commit()
      return this.toView(profile, this.isCredentialStorageReady())
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  async setDefault(publicId: string) {
    const profile = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    const option = findAgentProfileOption(profile.agentId, profile.provider)
    if (!option?.runnable)
      throw new TypeError('Only an available harness can be the default profile')
    const trx = await db.transaction()
    try {
      await AgentProfile.query({ client: trx }).update({ isDefault: false })
      profile.isDefault = true
      await profile.useTransaction(trx).save()
      await trx.commit()
    } catch (error) {
      await trx.rollback()
      throw error
    }
  }

  async verifySavedConnection(publicId: string) {
    const profile = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    const credential = await AgentProfileCredential.query()
      .where('agentProfileId', profile.id)
      .where('credentialRef', profile.credentialRef)
      .firstOrFail()
    const envelope = JSON.parse(credential.encryptedSecret) as EncryptedSecretEnvelope
    const apiKey = await decryptSecret(envelope, this.encryptionKey())
    await (this.connections ?? new AgentProfileConnectionService()).verify(
      profile.agentId,
      profile.provider,
      apiKey
    )
  }

  async remove(publicId: string) {
    const profile = await AgentProfile.query().where('publicId', publicId).firstOrFail()
    if (await this.isProfileInUse(profile)) throw new AgentProfileInUseError()
    await profile.delete()
  }

  private async isProfileInUse(profile: AgentProfile) {
    const evaluations = await Evaluation.query().whereIn('status', [...activeEvaluationStatuses])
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

  private validateConfiguration(input: SaveAgentProfileInput) {
    const option = findAgentProfileOption(input.agentId, input.provider)
    if (
      !option ||
      input.model !== option.model ||
      !option.reasoningEfforts.includes(input.reasoningEffort)
    ) {
      throw new TypeError(
        'The selected harness, provider, model, or reasoning option is unsupported'
      )
    }
    return option
  }

  private encryptionKey() {
    const key = env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY')
    if (!key || Buffer.from(key, 'base64').byteLength !== 32) {
      throw new AgentCredentialEncryptionError()
    }
    return key
  }

  private toView(profile: AgentProfile, credentialStorageReady: boolean) {
    const option = findAgentProfileOption(profile.agentId, profile.provider)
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
      modelName: option?.modelName ?? profile.model,
      reasoningEffort: profile.reasoningEffort ?? 'medium',
      keySuffix: profile.keySuffix,
      isDefault: profile.isDefault,
      status:
        profile.connectionVerifiedAt && credentialStorageReady
          ? ('ready' as const)
          : ('needs_setup' as const),
      lastUsedAt: profile.lastUsedAt?.toISO() ?? null,
      connectionVerifiedAt: profile.connectionVerifiedAt?.toISO() ?? null,
    }
  }
}
