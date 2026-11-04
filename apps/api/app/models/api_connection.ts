import type { DateTime } from 'luxon'
import { compose } from '@adonisjs/core/helpers'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class ApiConnection extends compose(BaseModel, withTenantScope()) {
  @column({ isPrimary: true })
  declare id: number

  @column()
  declare tenantId: string

  @column()
  declare apiId: number

  @column()
  declare sandboxUrl: string

  @column()
  declare headerNames: string

  @column({ serializeAs: null })
  declare encryptedHeaders: string

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null
}
