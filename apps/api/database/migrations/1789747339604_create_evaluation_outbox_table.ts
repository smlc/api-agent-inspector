import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_outbox'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('evaluation_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('evaluations')
      table.integer('run_id').unsigned().notNullable().references('id').inTable('evaluation_runs')
      table.string('event_type', 80).notNullable()
      table.json('payload').notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.timestamp('published_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index(['published_at', 'created_at'])
      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
