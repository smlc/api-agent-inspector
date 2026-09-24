import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'apis'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.string('public_id', 30).notNullable().unique()
      table.string('name', 120).notNullable()
      table.string('description', 500).nullable()
      table.string('docs_url', 500).notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')

      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
