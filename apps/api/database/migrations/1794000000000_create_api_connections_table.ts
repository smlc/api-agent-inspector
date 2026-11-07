import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'api_connections'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table
        .integer('api_id')
        .unsigned()
        .notNullable()
        .unique()
        .references('id')
        .inTable('apis')
        .onDelete('CASCADE')
      table.integer('version').unsigned().notNullable()
      table.string('sandbox_url', 500).notNullable()
      table.text('header_names').notNullable()
      table.text('encrypted_headers').notNullable()
      table.timestamp('revoked_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
