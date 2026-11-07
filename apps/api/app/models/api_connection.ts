import type { DateTime } from 'luxon'
import { compose } from '@adonisjs/core/helpers'
import { BaseModel, column } from '@adonisjs/lucid/orm'
import type { EncryptedSecretEnvelope } from '@api-agent-inspector/credential-crypto'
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

  @column({
    prepare: (value: string[]) => JSON.stringify(value),
    consume: (value: string) => JSON.parse(value) as string[],
  })
  declare headerNames: string[]

  @column({
    serializeAs: null,
    prepare: (value: EncryptedSecretEnvelope) => JSON.stringify(value),
    consume: (value: string) => JSON.parse(value) as EncryptedSecretEnvelope,
  })
  declare encryptedHeaders: EncryptedSecretEnvelope

  @column.dateTime({ autoCreate: true })
  declare createdAt: DateTime

  @column.dateTime({ autoCreate: true, autoUpdate: true })
  declare updatedAt: DateTime | null
}
