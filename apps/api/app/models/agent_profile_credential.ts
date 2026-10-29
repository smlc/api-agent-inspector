import { compose } from '@adonisjs/core/helpers'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class AgentProfileCredential extends compose(BaseModel, withTenantScope()) {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare tenantId: string

  @column()
  declare agentProfileId: number

  @column()
  declare credentialRef: string

  @column({ serializeAs: null })
  declare encryptedSecret: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: import('luxon').DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: import('luxon').DateTime | null
}
