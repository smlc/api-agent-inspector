import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "../credential_provider.js";
import { CredentialProvisioningError } from "../credential_provider.js";

export const builtinMockCredentialValue = "placeholder-mock-credential";

export class BuiltinMockCredentialProvider implements EvaluationCredentialProvider {
  async provision(
    plan: CredentialInjectionPlan,
    destination: CredentialSecretDestination,
  ): Promise<void> {
    if (plan.source !== "mock") {
      throw new CredentialProvisioningError("credential_provider_failed");
    }
    await destination.injectSecret(builtinMockCredentialValue);
  }

  async revoke(): Promise<void> {}
}
