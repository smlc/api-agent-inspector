import type {
  CreateEnvironmentInput,
  OutboundCredentialTarget,
} from "@api-agent-inspector/execution";
import {
  SANDBOX_CONTAINER_INSTANCE,
  resolveSandboxInstanceType,
} from "./sandbox_instance.js";
import type { SandboxInstanceType } from "./sandbox_instance.js";

const STARTUP_POLICY_KEY = "sandbox-startup-policy";

export interface SandboxStartupPolicy {
  allowInternet: boolean;
  allowedHosts: string[];
  instance: SandboxInstanceType;
  outboundCredentials: OutboundCredentialTarget[];
  recordedTargetHosts: string[];
  evaluationId: string;
  runId: string;
  attempt: number;
}

export function startupPolicyFrom(
  input: CreateEnvironmentInput,
): SandboxStartupPolicy {
  return {
    allowInternet: input.allowInternet ?? false,
    allowedHosts: [...new Set(input.allowedHosts ?? [])],
    instance:
      input.resourceLimits === undefined
        ? SANDBOX_CONTAINER_INSTANCE
        : resolveSandboxInstanceType(input.resourceLimits),
    outboundCredentials: [...(input.outboundCredentials ?? [])],
    recordedTargetHosts: [
      ...new Set(
        (input.recordedTargetHosts ?? []).map((host) => host.toLowerCase()),
      ),
    ],
    evaluationId: input.evaluationId,
    runId: input.runId,
    attempt: input.attempt,
  };
}

export function needsTrustedEgressCertificate(
  policy: SandboxStartupPolicy,
): boolean {
  return (
    policy.allowInternet ||
    policy.allowedHosts.length > 0 ||
    policy.outboundCredentials.length > 0
  );
}

export class SandboxStartupPolicyStore {
  private cached: SandboxStartupPolicy | null = null;

  constructor(private readonly storage: DurableObjectStorage) {}

  async save(policy: SandboxStartupPolicy): Promise<void> {
    this.cached = policy;
    await this.storage.put(STARTUP_POLICY_KEY, policy);
  }

  async load(): Promise<SandboxStartupPolicy> {
    if (this.cached !== null) {
      return this.cached;
    }
    const stored =
      await this.storage.get<Partial<SandboxStartupPolicy>>(STARTUP_POLICY_KEY);
    this.cached = {
      allowInternet: stored?.allowInternet ?? false,
      allowedHosts: stored?.allowedHosts ?? [],
      instance: stored?.instance ?? SANDBOX_CONTAINER_INSTANCE,
      outboundCredentials: stored?.outboundCredentials ?? [],
      recordedTargetHosts: stored?.recordedTargetHosts ?? [],
      evaluationId: stored?.evaluationId ?? "",
      runId: stored?.runId ?? "",
      attempt: stored?.attempt ?? 0,
    };
    return this.cached;
  }

  async trackOutboundCredential(
    target: OutboundCredentialTarget,
  ): Promise<SandboxStartupPolicy> {
    const policy = await this.load();
    if (
      policy.outboundCredentials.some(
        (entry) =>
          entry.host === target.host &&
          entry.header.toLowerCase() === target.header.toLowerCase(),
      )
    ) {
      return policy;
    }
    policy.outboundCredentials.push(target);
    await this.storage.put(STARTUP_POLICY_KEY, policy);
    return policy;
  }

  async clear(): Promise<void> {
    this.cached = null;
    await this.storage.delete(STARTUP_POLICY_KEY);
  }
}
