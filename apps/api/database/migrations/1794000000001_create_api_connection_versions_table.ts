import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'api_connection_versions'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table
        .integer('api_connection_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('api_connections')
        .onDelete('CASCADE')
      table.integer('version').unsigned().notNullable()
      table.string('credential_ref', 120).notNullable().unique()
      table.string('sandbox_url', 500).notNullable()
      table.text('header_names').notNullable()
      table.text('encrypted_headers').notNullable()
      table.timestamp('created_at').notNullable()

      table.unique(['api_connection_id', 'version'])
      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
