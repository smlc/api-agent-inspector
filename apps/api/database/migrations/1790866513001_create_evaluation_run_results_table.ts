import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_run_results'

  async up() {
    this.schema.createTable(this.tableName, (table) => {
      table.increments('id').notNullable()
      table
        .integer('evaluation_run_attempt_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('evaluation_run_attempts')
      table.string('outcome', 40).notNullable()
      table.json('result').notNullable()
      table.json('evidence_references').notNullable().defaultTo('[]')
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.unique('evaluation_run_attempt_id')
      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
