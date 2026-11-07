import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "../credential_provider.js";
import { CredentialProvisioningError } from "../credential_provider.js";
import type { ResolvedApiConnection } from "./api_connection_resolver.js";

export class ApiConnectionCredentialProvider implements EvaluationCredentialProvider {
  constructor(
    private readonly resolved: ResolvedApiConnection,
    private readonly fallback: EvaluationCredentialProvider,
  ) {}

  async provision(
    plan: CredentialInjectionPlan,
    destination: CredentialSecretDestination,
  ): Promise<void> {
    if (plan.source !== "api_connection") {
      return this.fallback.provision(plan, destination);
    }

    const planned = plan.injection.header.toLowerCase();
    const header = this.resolved.headers.find(
      (entry) => entry.name.toLowerCase() === planned,
    );
    if (!header) {
      throw new CredentialProvisioningError("credential_provider_failed");
    }
    await destination.injectSecret(header.value);
  }

  async revoke(plan: CredentialInjectionPlan): Promise<void> {
    if (plan.source !== "api_connection") {
      await this.fallback.revoke(plan);
    }
  }
}
