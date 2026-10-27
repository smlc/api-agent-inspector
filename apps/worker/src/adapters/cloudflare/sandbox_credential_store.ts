const OUTBOUND_CREDENTIAL_KEY_PREFIX = "outbound-credential:";

export interface OutboundCredentialRule {
  host: string;
  header: string;
  prefix?: string;
  value: string;
}

export class SandboxCredentialStore {
  constructor(private readonly storage: DurableObjectStorage) {}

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
    const stored = await this.storage.list({
      prefix: OUTBOUND_CREDENTIAL_KEY_PREFIX,
    });
    await Promise.all([...stored.keys()].map((key) => this.storage.delete(key)));
  }
}
