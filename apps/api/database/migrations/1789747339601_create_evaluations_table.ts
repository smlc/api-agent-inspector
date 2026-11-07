import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluations'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table.string('public_id', 30).notNullable().unique()
      table.integer('api_id').unsigned().notNullable().references('id').inTable('apis')
      table.integer('created_by_user_id').unsigned().notNullable().references('id').inTable('users')
      table.string('status', 40).notNullable()
      table.json('configuration_snapshot').notNullable()
      table.string('api_connection_ref', 120).nullable()
      table.integer('run_count').notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index('tenant_id')
      table.index(['tenant_id', 'api_id'])
      table.index(['tenant_id', 'created_at'])
      table.index('api_connection_ref')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
