import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'api_connections'

  async up() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(`ALTER TABLE ${this.tableName} ADD COLUMN IF NOT EXISTS version integer`)
    await this.schema.raw(`UPDATE ${this.tableName} SET version = 1 WHERE version IS NULL`)
    await this.schema.raw(`ALTER TABLE ${this.tableName} ALTER COLUMN version SET NOT NULL`)
    await this.schema.raw(
      `ALTER TABLE ${this.tableName} ADD COLUMN IF NOT EXISTS revoked_at timestamptz NULL`
    )
  }

  async down() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN IF EXISTS revoked_at`)
    await this.schema.raw(`ALTER TABLE ${this.tableName} DROP COLUMN IF EXISTS version`)
  }
}
