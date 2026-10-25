const ENVIRONMENT_SECRET_KEY_PREFIX = "injected-environment-secret:";
const OUTBOUND_CREDENTIAL_KEY_PREFIX = "outbound-credential:";

export interface OutboundCredentialRule {
  host: string;
  header: string;
  prefix?: string;
  value: string;
}

export class SandboxCredentialStore {
  constructor(private readonly storage: DurableObjectStorage) {}

  async putEnvironmentSecret(name: string, value: string): Promise<void> {
    await this.storage.put(`${ENVIRONMENT_SECRET_KEY_PREFIX}${name}`, value);
  }

  async deleteEnvironmentSecret(name: string): Promise<void> {
    await this.storage.delete(`${ENVIRONMENT_SECRET_KEY_PREFIX}${name}`);
  }

  async environmentSecrets(): Promise<Record<string, string>> {
    const stored = await this.storage.list<string>({
      prefix: ENVIRONMENT_SECRET_KEY_PREFIX,
    });
    return Object.fromEntries(
      [...stored.entries()].map(([key, value]) => [
        key.slice(ENVIRONMENT_SECRET_KEY_PREFIX.length),
        value,
      ]),
    );
  }

  async putOutboundRule(rule: OutboundCredentialRule): Promise<void> {
    await this.storage.put(
      `${OUTBOUND_CREDENTIAL_KEY_PREFIX}${rule.host}`,
      rule,
    );
  }

  async deleteOutboundRule(host: string): Promise<void> {
    await this.storage.delete(`${OUTBOUND_CREDENTIAL_KEY_PREFIX}${host}`);
  }

  async outboundRules(): Promise<OutboundCredentialRule[]> {
    const stored = await this.storage.list<OutboundCredentialRule>({
      prefix: OUTBOUND_CREDENTIAL_KEY_PREFIX,
    });
    return [...stored.values()];
  }

  async clear(): Promise<void> {
    const stored = await Promise.all([
      this.storage.list({ prefix: ENVIRONMENT_SECRET_KEY_PREFIX }),
      this.storage.list({ prefix: OUTBOUND_CREDENTIAL_KEY_PREFIX }),
    ]);
    await Promise.all(
      stored.flatMap((entries) =>
        [...entries.keys()].map((key) => this.storage.delete(key)),
      ),
    );
  }
}
