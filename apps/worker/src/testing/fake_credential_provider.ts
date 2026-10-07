import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "../credential_provider.js";

export interface FakeCredentialProviderOptions {
  failAfterInjection?: boolean;
}

export class FakeCredentialProvider implements EvaluationCredentialProvider {
  readonly provisionedCredentialRefs: string[] = [];
  readonly revokedCredentialRefs: string[] = [];
  private readonly credentialValues: Map<string, string>;

  constructor(
    credentials: Readonly<Record<string, string>>,
    private readonly options: FakeCredentialProviderOptions = {},
  ) {
    this.credentialValues = new Map(Object.entries(credentials));
  }

  async provision(
    plan: CredentialInjectionPlan,
    destination: CredentialSecretDestination,
  ): Promise<void> {
    const value = this.credentialValues.get(plan.credentialRef);
    if (value === undefined) {
      throw new Error("Fake credential is not configured");
    }

    this.provisionedCredentialRefs.push(plan.credentialRef);
    await destination.injectSecret(value);
    if (this.options.failAfterInjection) {
      throw new Error("Fake provider failure after injection");
    }
  }

  async revoke(plan: CredentialInjectionPlan): Promise<void> {
    this.revokedCredentialRefs.push(plan.credentialRef);
    this.credentialValues.delete(plan.credentialRef);
  }
}
