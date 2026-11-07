const OUTBOUND_CREDENTIAL_KEY_PREFIX = "outbound-credential:";

export interface OutboundCredentialRule {
  host: string;
  header: string;
  prefix?: string;
  value: string;
}

function outboundRuleKey(host: string, header: string): string {
  return `${OUTBOUND_CREDENTIAL_KEY_PREFIX}${JSON.stringify([host, header.toLowerCase()])}`;
}

export class SandboxCredentialStore {
  constructor(private readonly storage: DurableObjectStorage) {}

  async putOutboundRule(rule: OutboundCredentialRule): Promise<void> {
    await this.storage.put(outboundRuleKey(rule.host, rule.header), rule);
  }

  async deleteOutboundRule(host: string, header: string): Promise<void> {
    await this.storage.delete(outboundRuleKey(host, header));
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
