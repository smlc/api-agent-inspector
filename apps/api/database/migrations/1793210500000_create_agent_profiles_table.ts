import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'agent_profiles'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.string('public_id', 30).notNullable().unique()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.string('name', 120).notNullable()
      table.string('agent_id', 40).notNullable()
      table.string('provider', 40).notNullable()
      table.string('model', 120).notNullable()
      table.string('reasoning_effort', 20).nullable()
      table.string('credential_ref', 40).notNullable().unique()
      table.string('key_suffix', 4).notNullable()
      table.boolean('is_default').notNullable().defaultTo(false)
      table.string('connection_status', 20).notNullable()
      table.timestamp('connection_verified_at').nullable()
      table.timestamp('last_used_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index('tenant_id')
    })
    this.schema.raw(
      'create unique index agent_profiles_one_default_per_tenant on agent_profiles (tenant_id) where is_default'
    )
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
