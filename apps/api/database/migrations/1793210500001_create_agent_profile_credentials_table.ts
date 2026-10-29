import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'agent_profile_credentials'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table
        .integer('agent_profile_id')
        .unsigned()
        .notNullable()
        .unique()
        .references('id')
        .inTable('agent_profiles')
        .onDelete('CASCADE')
      table.string('credential_ref', 40).notNullable().unique()
      table.text('encrypted_secret').notNullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index('tenant_id')
      table.index(['tenant_id', 'credential_ref'])
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
