import {
  isEvaluationCredentialProvisioning,
  validateEvaluationCredentialProvisioning,
} from "@api-agent-inspector/shared";
import type {
  AgentProfileRunSettings,
  CredentialInjectionTarget,
  CredentialProvisioningSource,
  EvaluationAgentId,
  EvaluationAuthMethod,
  EvaluationCredentialProvisioning,
} from "@api-agent-inspector/shared";
import type {
  EnvironmentManifest,
  EnvironmentHandle,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import {
  isEnvironmentManifest,
  resolveWorkingDirectory,
  resolveWorkspacePath,
  translateWorkspacePathError,
  validateEnvironmentManifest,
} from "@api-agent-inspector/execution";

export type AgentRunStatus = "completed" | "failed" | "timed_out" | "cancelled";

export interface AgentRunInput {
  agentId: EvaluationAgentId;
  agentProfile?: Pick<AgentProfileRunSettings, "model" | "reasoningEffort">;
  taskKey: string;
  instructions: string;
  workingDirectory: string;
  instructionsPath: string;
  environment: EnvironmentHandle;
  execution: ExecutionEnvironment;
  timeoutMs: number;
  environmentVariables?: Readonly<Record<string, string>>;
}

export interface AgentRunResult {
  agentId: EvaluationAgentId;
  status: AgentRunStatus;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

export interface AgentHarness {
  run(input: AgentRunInput): Promise<AgentRunResult>;
}

export type AgentRunMappingErrorCategory =
  | "invalid_manifest"
  | "invalid_environment_variables"
  | "invalid_credential"
  | "credential_scope_mismatch"
  | "credential_expired";

export class AgentRunMappingError extends Error {
  constructor(
    readonly category: AgentRunMappingErrorCategory,
    message: string,
  ) {
    super(message);
    this.name = "AgentRunMappingError";
  }
}

export interface AgentRunCredentialScope {
  tenantId: string;
  evaluationId: string;
  runId: string;
}

export interface AgentRunMappingInput {
  manifest: unknown;
  environment: EnvironmentHandle;
  execution: ExecutionEnvironment;
  environmentVariables?: Readonly<Record<string, string>>;
  credentialProvisionings?: readonly unknown[];
  credentialScope?: AgentRunCredentialScope;
  now?: Date;
}

export interface CredentialInjectionPlan {
  authMethod: EvaluationAuthMethod;
  source: CredentialProvisioningSource;
  credentialRef: string;
  scope: AgentRunCredentialScope;
  expiresAt?: string;
  revocable: boolean;
  revocationRef?: string;
  injection: CredentialInjectionTarget;
}

export interface PreparedAgentRun {
  input: AgentRunInput;
  credentialInjectionPlans: CredentialInjectionPlan[];
}

const sensitiveEnvironmentVariableName =
  /(?:api[_-]?key|authorization|credential|password|secret|token)/i;

function resolveRunPaths(manifest: EnvironmentManifest): {
  workingDirectory: string;
  instructionsPath: string;
} {
  return translateWorkspacePathError(
    () => {
      const workingDirectory = resolveWorkingDirectory(
        manifest.repository.workingDirectory,
      );
      return {
        workingDirectory,
        instructionsPath: resolveWorkspacePath(
          workingDirectory,
          manifest.task.instructionsPath,
        ),
      };
    },
    (detail) =>
      new AgentRunMappingError(
        "invalid_manifest",
        `Cannot map invalid workspace path: ${detail}`,
      ),
  );
}

export function mapEnvironmentManifestToAgentRun(
  mapping: AgentRunMappingInput,
): PreparedAgentRun {
  const manifestIssues = validateEnvironmentManifest(mapping.manifest);
  if (manifestIssues.length > 0 || !isEnvironmentManifest(mapping.manifest)) {
    throw new AgentRunMappingError(
      "invalid_manifest",
      `Cannot map invalid environment manifest: ${manifestIssues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  const manifest = mapping.manifest as EnvironmentManifest;
  const allowedEnvironmentNames = new Set(
    manifest.nonSecretEnvironmentVariableNames.map((name) => name.trim()),
  );
  const environmentVariables = mapping.environmentVariables ?? {};

  for (const [name, value] of Object.entries(environmentVariables)) {
    if (
      typeof value !== "string" ||
      !allowedEnvironmentNames.has(name) ||
      sensitiveEnvironmentVariableName.test(name)
    ) {
      throw new AgentRunMappingError(
        "invalid_environment_variables",
        `Environment variable ${name} is not declared as non-secret in the manifest`,
      );
    }
  }

  const credentialInjectionPlans: CredentialInjectionPlan[] = [];
  for (const provisioning of mapping.credentialProvisionings ?? []) {
    const credentialIssues =
      validateEvaluationCredentialProvisioning(provisioning);
    if (
      credentialIssues.length > 0 ||
      !isEvaluationCredentialProvisioning(provisioning)
    ) {
      throw new AgentRunMappingError(
        "invalid_credential",
        `Cannot map invalid credential provisioning metadata: ${credentialIssues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
      );
    }

    const credential = provisioning as EvaluationCredentialProvisioning;
    if (
      mapping.credentialScope === undefined ||
      credential.scope.tenantId !== mapping.credentialScope.tenantId ||
      credential.scope.evaluationId !== mapping.credentialScope.evaluationId ||
      credential.scope.runId !== mapping.credentialScope.runId
    ) {
      throw new AgentRunMappingError(
        "credential_scope_mismatch",
        "Credential provisioning scope does not match the current run",
      );
    }

    const now = mapping.now ?? new Date();
    const expiresAt = credential.lifetime.expiresAt;
    if (expiresAt !== undefined && Date.parse(expiresAt) <= now.getTime()) {
      throw new AgentRunMappingError(
        "credential_expired",
        "Credential provisioning metadata is expired",
      );
    }

    credentialInjectionPlans.push({
      authMethod: credential.authMethod,
      source: credential.source,
      credentialRef: credential.credentialRef,
      scope: { ...credential.scope },
      ...(expiresAt === undefined ? {} : { expiresAt }),
      revocable: credential.revocation.revocable,
      ...(credential.revocation.revocationRef === undefined
        ? {}
        : { revocationRef: credential.revocation.revocationRef }),
      injection: { ...credential.injection },
    });
  }

  const paths = resolveRunPaths(manifest);

  return {
    input: {
      agentId: manifest.agentId,
      ...(manifest.agentProfile === undefined
        ? {}
        : {
            agentProfile: {
              model: manifest.agentProfile.model,
              reasoningEffort: manifest.agentProfile.reasoningEffort,
            },
          }),
      taskKey: manifest.target.task.key,
      instructions: manifest.task.scenario,
      workingDirectory: paths.workingDirectory,
      instructionsPath: paths.instructionsPath,
      environment: mapping.environment,
      execution: mapping.execution,
      timeoutMs: manifest.target.execution.timeoutMs,
      environmentVariables: { ...environmentVariables },
    },
    credentialInjectionPlans,
  };
}

export { CodexAgentHarness } from "./codex_harness.js";
export {
  providerCredentialSpecs,
  reconcileProviderCredentials,
} from "./provider_credentials.js";
export type {
  ProviderCredentialReconciliation,
  ProviderCredentialReconciliationReason,
  ProviderCredentialSpec,
} from "./provider_credentials.js";
