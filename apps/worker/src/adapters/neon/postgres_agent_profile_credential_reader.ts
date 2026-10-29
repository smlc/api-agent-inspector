import { Client } from "pg";

export class PostgresAgentProfileCredentialReader {
  constructor(private readonly connectionString: string) {}

  async read(tenantId: string, credentialRef: string): Promise<string | null> {
    const client = new Client({ connectionString: this.connectionString });
    await client.connect();
    try {
      const result = await client.query<{ encrypted_secret: string }>(
        `select c.encrypted_secret
         from agent_profile_credentials c
         join agent_profiles p on p.id = c.agent_profile_id
         where p.tenant_id = $1 and p.credential_ref = $2
         limit 1`,
        [tenantId, credentialRef],
      );
      return result.rows[0]?.encrypted_secret ?? null;
    } finally {
      await client.end();
    }
  }
}
