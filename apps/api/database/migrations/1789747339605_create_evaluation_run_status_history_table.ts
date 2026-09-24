import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_run_status_history'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('evaluation_run_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('evaluation_runs')
      table.string('status', 40).notNullable()
      table.timestamp('ended_at').nullable()
      table.integer('duration_ms').nullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index(['evaluation_run_id', 'created_at'])
      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
