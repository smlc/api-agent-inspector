import { Client } from "pg";
import type {
  ApiConnectionReader,
  StoredApiConnectionVersion,
} from "../../api_connection/api_connection_resolver.js";

export class PostgresApiConnectionReader implements ApiConnectionReader {
  constructor(private readonly connectionString: string) {}

  async read(
    tenantId: string,
    credentialRef: string,
  ): Promise<StoredApiConnectionVersion | null> {
    const client = new Client({ connectionString: this.connectionString });
    await client.connect();
    try {
      // A revocation applies only to versions saved before it, so a later save restores access.
      const result = await client.query<{
        sandbox_url: string;
        encrypted_headers: string;
        revoked_at: Date | null;
      }>(
        `select v.sandbox_url, v.encrypted_headers,
                case when c.revoked_at is not null and c.revoked_at >= v.created_at
                     then c.revoked_at end as revoked_at
         from api_connection_versions v
         join api_connections c on c.id = v.api_connection_id
         where v.tenant_id = $1 and v.credential_ref = $2
         limit 1`,
        [tenantId, credentialRef],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        sandboxUrl: row.sandbox_url,
        revokedAt: row.revoked_at === null ? null : new Date(row.revoked_at),
        encryptedHeaders: JSON.parse(row.encrypted_headers),
      };
    } finally {
      await client.end();
    }
  }
}
