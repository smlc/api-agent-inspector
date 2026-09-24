import { TenantSchema } from '#database/schema'
import { randomUUID } from 'node:crypto'
import { beforeCreate } from '@adonisjs/lucid/orm'

export default class Tenant extends TenantSchema {
  static selfAssignPrimaryKey = true

  @beforeCreate()
  static assignId(tenant: Tenant) {
    tenant.id ??= randomUUID()
  }
}
