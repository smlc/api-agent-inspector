import type {
  AgentRunCredentialScope,
  CredentialInjectionPlan,
  PreparedAgentRun,
} from "@api-agent-inspector/agents";
import type {
  EnvironmentHandle,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import type { CredentialInjectionTarget } from "@api-agent-inspector/shared";

export interface CredentialSecretDestination {
  injectSecret(secretValue: string): Promise<void>;
}

export interface EvaluationCredentialProvider {
  provision(
    plan: CredentialInjectionPlan,
    destination: CredentialSecretDestination,
  ): Promise<void>;
  revoke(plan: CredentialInjectionPlan): Promise<void>;
}

export type CredentialProvisioningFailureCategory =
  | "invalid_credential_plan"
  | "credential_scope_mismatch"
  | "credential_expired"
  | "credential_provider_failed"
  | "credential_injection_failed"
  | "credential_cleanup_failed";

export class CredentialProvisioningError extends Error {
  constructor(readonly category: CredentialProvisioningFailureCategory) {
    super(`Evaluation credential provisioning failed: ${category}`);
    this.name = "CredentialProvisioningError";
  }
}

export interface ProvisionAgentRunCredentialInput {
  preparedRun: PreparedAgentRun;
  environment: EnvironmentHandle;
  expectedScope: AgentRunCredentialScope;
  provider: EvaluationCredentialProvider;
  injector: SecureCredentialInjector;
  now?: Date;
}

export interface ProvisionedCredentialSession {
  cleanup(): Promise<void>;
}

function sameScope(
  left: CredentialInjectionPlan["scope"],
  right: AgentRunCredentialScope,
): boolean {
  return (
    left.tenantId === right.tenantId &&
    left.evaluationId === right.evaluationId &&
    left.runId === right.runId
  );
}

function targetKey(target: CredentialInjectionTarget): string {
  switch (target.kind) {
    case "environment":
      return `environment:${target.name}`;
    case "file":
      return `file:${target.path}`;
    case "outbound_header":
      return `outbound_header:${target.host}`;
  }
}

export async function provisionAgentRunCredentials(
  input: ProvisionAgentRunCredentialInput,
): Promise<ProvisionedCredentialSession> {
  const plans = input.preparedRun.credentialInjectionPlans;
  const now = input.now ?? new Date();
  const seenTargets = new Set<string>();

  for (const plan of plans) {
    if (
      plan.credentialRef.trim() === "" ||
      plan.scope.tenantId.trim() === "" ||
      plan.scope.evaluationId.trim() === "" ||
      plan.scope.runId.trim() === "" ||
      !Number.isFinite(Date.parse(plan.expiresAt))
    ) {
      throw new CredentialProvisioningError("invalid_credential_plan");
    }
    if (!sameScope(plan.scope, input.expectedScope)) {
      throw new CredentialProvisioningError("credential_scope_mismatch");
    }
    if (Date.parse(plan.expiresAt) <= now.getTime()) {
      throw new CredentialProvisioningError("credential_expired");
    }
    const key = targetKey(plan.injection);
    if (seenTargets.has(key)) {
      throw new CredentialProvisioningError("invalid_credential_plan");
    }
    seenTargets.add(key);
  }

  const provisionedPlans: CredentialInjectionPlan[] = [];
  const cleanup = async (
    activePlans: ReadonlyArray<CredentialInjectionPlan>,
  ) => {
    let failed = false;
    for (const plan of [...activePlans].reverse()) {
      try {
        await input.injector.clearSecret(input.environment, plan.injection);
      } catch {
        failed = true;
      }
      if (plan.revocable) {
        try {
          await input.provider.revoke(plan);
        } catch {
          failed = true;
        }
      }
    }
    if (failed) {
      throw new CredentialProvisioningError("credential_cleanup_failed");
    }
  };

  for (const plan of plans) {
    provisionedPlans.push(plan);
    let injectionFailed = false;
    let injectionCount = 0;
    try {
      await input.provider.provision(plan, {
        injectSecret: async (secretValue) => {
          if (typeof secretValue !== "string" || secretValue.length === 0) {
            injectionFailed = true;
            throw new Error("Credential provider returned an empty secret");
          }
          injectionCount += 1;
          if (injectionCount > 1) {
            injectionFailed = true;
            throw new Error("Credential provider attempted repeated injection");
          }
          try {
            await input.injector.injectSecret(
              input.environment,
              plan.injection,
              secretValue,
            );
          } catch {
            injectionFailed = true;
            throw new Error("Secure credential injection failed");
          }
        },
      });
      if (injectionCount !== 1) {
        throw new Error(
          "Credential provider completed without injecting a secret",
        );
      }
    } catch {
      try {
        await cleanup(provisionedPlans);
      } catch {
        throw new CredentialProvisioningError("credential_cleanup_failed");
      }
      throw new CredentialProvisioningError(
        injectionFailed
          ? "credential_injection_failed"
          : "credential_provider_failed",
      );
    }
  }

  let cleanupPromise: Promise<void> | undefined;
  return {
    cleanup(): Promise<void> {
      cleanupPromise ??= cleanup(provisionedPlans);
      return cleanupPromise;
    },
  };
}
