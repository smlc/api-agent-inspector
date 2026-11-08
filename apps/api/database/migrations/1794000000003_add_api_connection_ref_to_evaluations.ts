import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluations'

  async up() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD COLUMN IF NOT EXISTS api_connection_ref varchar(120) NULL`
    )
    await this.schema.raw(
      `CREATE INDEX IF NOT EXISTS evaluations_api_connection_ref_index ON ${this.tableName} (api_connection_ref)`
    )
  }

  async down() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(`DROP INDEX IF EXISTS evaluations_api_connection_ref_index`)
    await this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN IF EXISTS api_connection_ref`)
  }
}
