import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import {
  createSecretKeyring,
  decryptSecret,
} from "@api-agent-inspector/credential-crypto";
import type { EncryptedSecretEnvelope } from "@api-agent-inspector/credential-crypto";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "../../credential_provider.js";
import { CredentialProvisioningError } from "../../credential_provider.js";
import type { PostgresAgentProfileCredentialReader } from "../neon/postgres_agent_profile_credential_reader.js";

export interface AgentProfileEncryption {
  key: string;
  keyId: string;
}

export class AgentProfileCredentialProvider implements EvaluationCredentialProvider {
  constructor(
    private readonly fallback: EvaluationCredentialProvider,
    private readonly credentials: PostgresAgentProfileCredentialReader,
    private readonly encryption: AgentProfileEncryption,
  ) {}

  async provision(
    plan: CredentialInjectionPlan,
    destination: CredentialSecretDestination,
  ): Promise<void> {
    if (plan.source !== "agent_profile") {
      return this.fallback.provision(plan, destination);
    }

    let secret: string;
    try {
      const encrypted = await this.credentials.read(
        plan.scope.tenantId,
        plan.credentialRef,
      );
      if (!encrypted) throw new Error("Credential reference was not found");
      const envelope = JSON.parse(encrypted) as EncryptedSecretEnvelope;
      const keyring = createSecretKeyring(
        this.encryption.key,
        this.encryption.keyId,
      );
      secret = await decryptSecret(envelope, keyring, {
        tenantId: plan.scope.tenantId,
        credentialRef: plan.credentialRef,
      });
    } catch {
      throw new CredentialProvisioningError("credential_provider_failed");
    }
    await destination.injectSecret(secret);
  }

  async revoke(plan: CredentialInjectionPlan): Promise<void> {
    if (plan.source !== "agent_profile") await this.fallback.revoke(plan);
  }
}
