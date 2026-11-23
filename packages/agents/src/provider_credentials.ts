import type {
  EvaluationAgentId,
  EvaluationCredentialProvisioning,
} from "@api-agent-inspector/shared";

export interface ProviderCredentialSpec {
  host: string;
  header: string;
  prefix?: string;
  environmentVariable: string;
  placeholder: string;
}

export const providerCredentialSpecs = {
  codex: {
    host: "api.openai.com",
    header: "authorization",
    prefix: "Bearer ",
    environmentVariable: "CODEX_API_KEY",
    placeholder: "sk-codex-egress-placeholder",
  },
  "claude-code": {
    host: "api.anthropic.com",
    header: "x-api-key",
    environmentVariable: "ANTHROPIC_API_KEY",
    placeholder: "sk-ant-egress-placeholder",
  },
} as const satisfies Partial<Record<EvaluationAgentId, ProviderCredentialSpec>>;

export type ProviderCredentialReconciliationReason =
  | "agent_profile_missing"
  | "agent_profile_mismatch";

export type ProviderCredentialReconciliation =
  | { ok: true }
  | { ok: false; reason: ProviderCredentialReconciliationReason };

function matchesSpec(
  provisioning: EvaluationCredentialProvisioning,
  spec: ProviderCredentialSpec,
): boolean {
  const { injection } = provisioning;
  return (
    injection.host.toLowerCase() === spec.host &&
    injection.header.toLowerCase() === spec.header &&
    (injection.prefix ?? "") === (spec.prefix ?? "")
  );
}

export function reconcileProviderCredentials(
  agentId: EvaluationAgentId,
  provisionings: readonly EvaluationCredentialProvisioning[],
): ProviderCredentialReconciliation {
  const spec = (
    providerCredentialSpecs as Partial<
      Record<EvaluationAgentId, ProviderCredentialSpec>
    >
  )[agentId];
  if (spec === undefined) return { ok: true };

  const profiles = provisionings.filter(
    (entry) => entry.source === "agent_profile",
  );
  if (profiles.length === 0) {
    return { ok: false, reason: "agent_profile_missing" };
  }
  if (!profiles.some((entry) => matchesSpec(entry, spec))) {
    return { ok: false, reason: "agent_profile_mismatch" };
  }
  return { ok: true };
}
