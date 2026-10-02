import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_runs'

  async up() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD COLUMN IF NOT EXISTS fencing_token bigint NOT NULL DEFAULT 0`
    )
  }

  async down() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN IF EXISTS fencing_token`)
  }
}
