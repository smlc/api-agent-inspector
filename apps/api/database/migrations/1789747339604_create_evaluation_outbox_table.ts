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
      table.integer('attempt').notNullable().defaultTo(1)
      table.json('payload').notNullable()
      table.uuid('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE')
      table.timestamp('published_at').nullable()
      table.string('dispatch_claim_token', 36).nullable()
      table.timestamp('dispatch_lease_expires_at').nullable()
      table.timestamp('created_at').notNullable()
      table.timestamp('updated_at').nullable()

      table.index(['published_at', 'created_at'])
      table.index(
        ['event_type', 'published_at', 'dispatch_lease_expires_at'],
        'evaluation_outbox_retry_claim_idx'
      )
      table.unique(['run_id', 'attempt'], {
        indexName: 'evaluation_outbox_run_attempt_unique',
      })
      table.index('tenant_id')
    })
  }

  async down() {
    this.schema.dropTable(this.tableName)
  }
}
