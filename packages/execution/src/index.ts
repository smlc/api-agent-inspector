import {
  agentModelProviderIds,
  normalizeEvaluationTargetConfiguration,
  validateEvaluationTargetConfiguration,
} from "@api-agent-inspector/shared";
import type {
  AgentProfileRunSettings,
  CredentialInjectionTarget,
  EvaluationAgentId,
  EvaluationTargetConfiguration,
  ObservedApiInteraction,
} from "@api-agent-inspector/shared";
import type { SandboxResourceRequest } from "./sandbox_resources.js";

export interface EnvironmentHandle {
  id: string;
}

export type EnvironmentCleanupTrigger =
  "success" | "failure" | "timeout" | "cancellation" | "retry";

export interface EnvironmentRepositoryFile {
  path: string;
  content: string;
}

export type EnvironmentRepository =
  | { kind: "empty"; workingDirectory: string }
  | {
      kind: "inline";
      workingDirectory: string;
      files: EnvironmentRepositoryFile[];
    };

export interface EnvironmentTask {
  scenario: string;
  instructionsPath: string;
  setupCommands: string[];
  testCommands: string[];
}

export interface EnvironmentCleanup {
  destroyOn: EnvironmentCleanupTrigger[];
  artifactPaths: string[];
}

export interface EnvironmentManifest {
  target: EvaluationTargetConfiguration;
  agentId: EvaluationAgentId;
  agentProfile?: AgentProfileRunSettings;
  repository: EnvironmentRepository;
  task: EnvironmentTask;
  nonSecretEnvironmentVariableNames: string[];
  cleanup: EnvironmentCleanup;
}

export interface EnvironmentManifestValidationIssue {
  field: string;
  message: string;
}

const cleanupTriggers: EnvironmentCleanupTrigger[] = [
  "success",
  "failure",
  "timeout",
  "cancellation",
  "retry",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateText(
  value: unknown,
  field: string,
  issues: EnvironmentManifestValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validatePath(
  value: unknown,
  field: string,
  issues: EnvironmentManifestValidationIssue[],
) {
  validateText(value, field, issues);
  const path = typeof value === "string" ? value.trim() : "";
  if (path !== "" && (path.includes("..") || !path.startsWith("/"))) {
    issues.push({
      field,
      message: "must be an absolute path without parent traversal",
    });
  }
}

function validateRelativePath(
  value: unknown,
  field: string,
  issues: EnvironmentManifestValidationIssue[],
) {
  validateText(value, field, issues);
  const path = typeof value === "string" ? value.trim() : "";
  if (path !== "" && (path.startsWith("/") || path.includes(".."))) {
    issues.push({
      field,
      message: "must be a relative path without parent traversal",
    });
  }
}

function validateRepositoryFiles(
  value: unknown,
  issues: EnvironmentManifestValidationIssue[],
) {
  const field = "repository.files";
  if (!Array.isArray(value)) {
    issues.push({ field, message: "must be an array" });
    return;
  }

  const seen = new Set<string>();
  value.forEach((file, index) => {
    if (!isRecord(file)) {
      issues.push({
        field: `${field}[${index}]`,
        message: "must be an object",
      });
      return;
    }

    validateRelativePath(file.path, `${field}[${index}].path`, issues);
    if (typeof file.content !== "string") {
      issues.push({
        field: `${field}[${index}].content`,
        message: "must be a string",
      });
    }

    if (typeof file.path === "string") {
      const normalizedPath = file.path.trim();
      if (seen.has(normalizedPath)) {
        issues.push({
          field: `${field}[${index}].path`,
          message: "must be unique",
        });
      }
      seen.add(normalizedPath);
    }
  });
}

function validateCommands(
  value: unknown,
  field: string,
  issues: EnvironmentManifestValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push({ field, message: "must be an array" });
    return;
  }

  value.forEach((command, index) => {
    validateText(command, `${field}[${index}]`, issues);
  });
}

export function validateEnvironmentManifest(
  value: unknown,
): EnvironmentManifestValidationIssue[] {
  const issues: EnvironmentManifestValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "manifest", message: "must be an object" }];
  }

  for (const issue of validateEvaluationTargetConfiguration(value.target)) {
    issues.push({ field: `target.${issue.field}`, message: issue.message });
  }

  validateText(value.agentId, "agentId", issues);
  if (value.agentProfile !== undefined) {
    if (!isRecord(value.agentProfile)) {
      issues.push({ field: "agentProfile", message: "must be an object" });
    } else {
      validateText(
        value.agentProfile.profileId,
        "agentProfile.profileId",
        issues,
      );
      validateText(value.agentProfile.model, "agentProfile.model", issues);
      validateText(
        value.agentProfile.reasoningEffort,
        "agentProfile.reasoningEffort",
        issues,
      );
      if (
        typeof value.agentProfile.provider !== "string" ||
        !(agentModelProviderIds as readonly string[]).includes(
          value.agentProfile.provider,
        )
      ) {
        issues.push({
          field: "agentProfile.provider",
          message: "must be a supported provider",
        });
      }
    }
  }

  if (!isRecord(value.repository)) {
    issues.push({ field: "repository", message: "must be an object" });
  } else {
    const kind = value.repository.kind;
    if (kind !== "empty" && kind !== "inline") {
      issues.push({
        field: "repository.kind",
        message: "must be empty or inline",
      });
    }
    validatePath(
      value.repository.workingDirectory,
      "repository.workingDirectory",
      issues,
    );

    if (kind === "inline") {
      validateRepositoryFiles(value.repository.files, issues);
    }
  }

  if (!isRecord(value.task)) {
    issues.push({ field: "task", message: "must be an object" });
  } else {
    validateText(value.task.scenario, "task.scenario", issues);
    validatePath(value.task.instructionsPath, "task.instructionsPath", issues);
    validateCommands(value.task.setupCommands, "task.setupCommands", issues);
    validateCommands(value.task.testCommands, "task.testCommands", issues);
  }

  if (!Array.isArray(value.nonSecretEnvironmentVariableNames)) {
    issues.push({
      field: "nonSecretEnvironmentVariableNames",
      message: "must be an array",
    });
  } else {
    value.nonSecretEnvironmentVariableNames.forEach((name, index) => {
      validateText(name, `nonSecretEnvironmentVariableNames[${index}]`, issues);
      if (typeof name === "string" && name.includes("=")) {
        issues.push({
          field: `nonSecretEnvironmentVariableNames[${index}]`,
          message: "must contain a name only, not a value",
        });
      }
    });
  }

  if (!isRecord(value.cleanup)) {
    issues.push({ field: "cleanup", message: "must be an object" });
  } else {
    if (!Array.isArray(value.cleanup.destroyOn)) {
      issues.push({ field: "cleanup.destroyOn", message: "must be an array" });
    } else {
      for (const trigger of cleanupTriggers) {
        if (!value.cleanup.destroyOn.includes(trigger)) {
          issues.push({
            field: "cleanup.destroyOn",
            message: `must include ${trigger}`,
          });
        }
      }
    }

    if (!Array.isArray(value.cleanup.artifactPaths)) {
      issues.push({
        field: "cleanup.artifactPaths",
        message: "must be an array",
      });
    } else {
      value.cleanup.artifactPaths.forEach((path, index) => {
        validatePath(path, `cleanup.artifactPaths[${index}]`, issues);
      });
    }
  }

  return issues;
}

export function isEnvironmentManifest(
  value: unknown,
): value is EnvironmentManifest {
  return validateEnvironmentManifest(value).length === 0;
}

function normalizeRepository(
  repository: EnvironmentRepository,
): EnvironmentRepository {
  if (repository.kind === "empty") {
    return {
      kind: "empty",
      workingDirectory: repository.workingDirectory.trim(),
    };
  }

  return {
    kind: "inline",
    workingDirectory: repository.workingDirectory.trim(),
    files: [...repository.files]
      .map((file) => ({ path: file.path.trim(), content: file.content }))
      .sort((left, right) => left.path.localeCompare(right.path)),
  };
}

export function normalizeEnvironmentManifest(
  value: EnvironmentManifest,
): EnvironmentManifest {
  const issues = validateEnvironmentManifest(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid environment manifest: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  const triggerOrder = new Map(
    cleanupTriggers.map((trigger, index) => [trigger, index]),
  );

  return {
    target: normalizeEvaluationTargetConfiguration(value.target),
    agentId: value.agentId,
    ...(value.agentProfile === undefined
      ? {}
      : { agentProfile: { ...value.agentProfile } }),
    repository: normalizeRepository(value.repository),
    task: {
      scenario: value.task.scenario.trim(),
      instructionsPath: value.task.instructionsPath.trim(),
      setupCommands: value.task.setupCommands.map((command) => command.trim()),
      testCommands: value.task.testCommands.map((command) => command.trim()),
    },
    nonSecretEnvironmentVariableNames: [
      ...value.nonSecretEnvironmentVariableNames,
    ]
      .map((name) => name.trim())
      .sort(),
    cleanup: {
      destroyOn: [...value.cleanup.destroyOn].sort(
        (left, right) => triggerOrder.get(left)! - triggerOrder.get(right)!,
      ),
      artifactPaths: [...value.cleanup.artifactPaths]
        .map((path) => path.trim())
        .sort(),
    },
  };
}

export function serializeEnvironmentManifest(
  value: EnvironmentManifest,
): string {
  return JSON.stringify(normalizeEnvironmentManifest(value));
}

export interface OutboundCredentialTarget {
  host: string;
  header: string;
  prefix?: string;
}

export interface CreateEnvironmentInput {
  evaluationId: string;
  runId: string;
  attempt: number;
  allowInternet?: boolean;
  allowedHosts?: string[];
  resourceLimits?: SandboxResourceRequest;
  outboundCredentials?: OutboundCredentialTarget[];
  /** Exact `host[:port]` values whose traffic is recorded in full at the egress gateway. */
  recordedTargetHosts?: string[];
}

export type EgressRecordCategory = "target_api" | "external";

export interface EgressRecord {
  category: EgressRecordCategory;
  interaction: ObservedApiInteraction;
}

export interface EgressRecordsDrain {
  records: EgressRecord[];
  droppedTargetApi: number;
  droppedExternal: number;
}

export interface ExecOptions {
  cwd?: string;
  env?: Readonly<Record<string, string>>;
  timeoutMs?: number;
}

export interface ExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface Artifact {
  path: string;
  content: Uint8Array;
  contentType: string;
}

export interface ExecutionEnvironment {
  assertResourceLimitsSupported(limits: SandboxResourceRequest): void;
  create(input: CreateEnvironmentInput): Promise<EnvironmentHandle>;
  writeFile(
    environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void>;
  readFile(environment: EnvironmentHandle, path: string): Promise<Uint8Array>;
  exec(
    environment: EnvironmentHandle,
    command: string,
    options?: ExecOptions,
  ): Promise<ExecResult>;
  collectArtifacts(
    environment: EnvironmentHandle,
    paths: ReadonlyArray<string>,
  ): Promise<Artifact[]>;
  /** Drains the egress recordings captured at the gateway for this environment, in capture order. */
  readEgressRecords(
    environment: EnvironmentHandle,
  ): Promise<EgressRecordsDrain>;
  destroy(environment: EnvironmentHandle): Promise<void>;
}

export interface SecureCredentialInjector {
  injectSecret(
    environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
    secretValue: string,
  ): Promise<void>;
  clearSecret(
    environment: EnvironmentHandle,
    target: CredentialInjectionTarget,
  ): Promise<void>;
}

export { SANDBOX_IMAGE_PINS } from "./sandbox_image_pins.js";
export type {
  SandboxImageBuildVars,
  SandboxImagePins,
} from "./sandbox_image_pins.js";
export {
  SandboxResourceLimitsError,
  assertSandboxResourceRequest,
} from "./sandbox_resources.js";
export type { SandboxResourceRequest } from "./sandbox_resources.js";
export {
  WorkspacePathError,
  resolveWorkingDirectory,
  resolveWorkspacePath,
  translateWorkspacePathError,
} from "./workspace_paths.js";
