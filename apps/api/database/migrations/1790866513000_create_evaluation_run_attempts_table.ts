import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_run_attempts'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('evaluation_run_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('evaluation_runs')
      table.integer('attempt').unsigned().notNullable()
      table.string('status', 40).notNullable()
      table.bigInteger('fencing_token').nullable()
      table.timestamp('lease_expires_at').nullable()
      table.timestamp('started_at').nullable()
      table.timestamp('completed_at').nullable()
      table.string('failure_category', 80).nullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.unique(['evaluation_run_id', 'attempt'])
      table.index(['status', 'lease_expires_at'])
      table.index(['evaluation_run_id', 'attempt'])
      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
