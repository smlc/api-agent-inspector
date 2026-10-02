import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_outbox'

  async up() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw(
      `ALTER TABLE ${this.tableName}
       ADD COLUMN IF NOT EXISTS attempt integer NOT NULL DEFAULT 1,
       ADD COLUMN IF NOT EXISTS dispatch_claim_token varchar(36),
       ADD COLUMN IF NOT EXISTS dispatch_lease_expires_at timestamptz`
    )
    await this.schema.raw(
      `CREATE UNIQUE INDEX IF NOT EXISTS evaluation_outbox_run_attempt_unique ON ${this.tableName} (run_id, attempt)`
    )
    await this.schema.raw(
      `CREATE INDEX IF NOT EXISTS evaluation_outbox_retry_claim_idx ON ${this.tableName} (event_type, published_at, dispatch_lease_expires_at)`
    )
  }

  async down() {
    const client = (this.schema as unknown as { client: { config: { client: string } } }).client
    if (client.config.client !== 'pg') {
      return
    }

    await this.schema.raw('DROP INDEX IF EXISTS evaluation_outbox_retry_claim_idx')
    await this.schema.raw('DROP INDEX IF EXISTS evaluation_outbox_run_attempt_unique')
    await this.schema.raw(
      `ALTER TABLE ${this.tableName}
       DROP COLUMN IF EXISTS dispatch_lease_expires_at,
       DROP COLUMN IF EXISTS dispatch_claim_token,
       DROP COLUMN IF EXISTS attempt`
    )
  }
}
