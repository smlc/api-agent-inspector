import { compose } from '@adonisjs/core/helpers'
import { BaseModel, beforeCreate, column } from '@adonisjs/lucid/orm'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { nanoid } from 'nanoid'
import type { AgentModelProviderId, EvaluationAgentId } from '@api-agent-inspector/shared'
import { withTenantScope } from '#models/mixins/with_tenant_scope'
import { TenantContext } from '#services/tenant_context'

export default class AgentProfile extends compose(BaseModel, withTenantScope()) {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare publicId: string

  @column()
  declare tenantId: string

  @column()
  declare name: string

  @column()
  declare agentId: EvaluationAgentId

  @column()
  declare provider: AgentModelProviderId

  @column()
  declare model: string

  @column()
  declare reasoningEffort: string | null

  @column()
  declare credentialRef: string

  @column()
  declare keySuffix: string

  @column()
  declare isDefault: boolean

  @column()
  declare connectionStatus: 'verified' | 'failed'

  @column.dateTime()
  declare connectionVerifiedAt: import('luxon').DateTime | null

  @column.dateTime()
  declare lastUsedAt: import('luxon').DateTime | null

  @column.dateTime({ autoCreate: true })
  declare createdAt: import('luxon').DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: import('luxon').DateTime | null

  @beforeCreate()
  static assignPublicId(profile: AgentProfile) {
    profile.publicId ??= `agent_${nanoid(15)}`
  }

  static async lockTenantForProfileWrites(client: TransactionClientContract) {
    await client.from('tenants').where('id', TenantContext.getIdOrFail()).forUpdate()
  }
}
