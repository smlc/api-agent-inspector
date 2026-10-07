import type { AgentRunResult } from "@api-agent-inspector/agents";
import type {
  EnvironmentHandle,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import type {
  ArtifactReference,
  EvaluationObservedEvidence,
  EvaluationTargetConfiguration,
  EvaluationTaskDefinition,
  JsonValue,
} from "@api-agent-inspector/shared";
import {
  evaluationAgentIds,
  isEvaluationObservedEvidence,
  isEvaluationTargetConfiguration,
  isEvaluationTaskDefinition,
  normalizeEvaluationObservedEvidence,
  normalizeEvaluationTargetConfiguration,
  normalizeEvaluationTaskDefinition,
  validateEvaluationObservedEvidence,
  validateEvaluationTargetConfiguration,
  validateEvaluationTaskDefinition,
} from "@api-agent-inspector/shared";

export type GraderStatus = "pass" | "fail" | "partial";

export type FailureCategory =
  "api_dx" | "agent" | "environment" | "infrastructure" | "grader";

export interface GraderEvidence {
  kind: string;
  expected?: JsonValue;
  observed?: JsonValue;
  values?: Readonly<Record<string, JsonValue>>;
  artifacts: ArtifactReference[];
}

export interface GraderInput {
  evaluationId: string;
  runId: string;
  taskKey: string;
  configuration: EvaluationTargetConfiguration;
  taskDefinition: EvaluationTaskDefinition;
  observedEvidence: EvaluationObservedEvidence;
  agentResult: AgentRunResult;
  environment: EnvironmentHandle;
  execution: ExecutionEnvironment;
}

export interface GraderInputMappingRequest {
  evaluationId: string;
  runId: string;
  configuration: unknown;
  taskDefinition: unknown;
  observedEvidence: unknown;
  agentResult: unknown;
  environment: EnvironmentHandle;
  execution: ExecutionEnvironment;
}

export class GraderInputMappingError extends Error {
  constructor(
    readonly failureCategory: FailureCategory,
    message: string,
  ) {
    super(message);
    this.name = "GraderInputMappingError";
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isAgentRunResult(value: unknown): value is AgentRunResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const result = value as Record<string, unknown>;
  return (
    evaluationAgentIds.includes(result.agentId as (typeof evaluationAgentIds)[number]) &&
    ["completed", "failed", "timed_out", "cancelled"].includes(
      result.status as string,
    ) &&
    (typeof result.exitCode === "number" || result.exitCode === null) &&
    typeof result.stdout === "string" &&
    typeof result.stderr === "string" &&
    typeof result.durationMs === "number" &&
    Number.isFinite(result.durationMs) &&
    result.durationMs >= 0
  );
}

export function classifyAgentRunFailure(
  result: AgentRunResult,
): FailureCategory | null {
  return result.status === "completed" && result.exitCode === 0 ? null : "agent";
}

export function mapResolvedInputsToGraderInput(
  request: GraderInputMappingRequest,
): GraderInput {
  if (!isNonEmptyString(request.evaluationId) || !isNonEmptyString(request.runId)) {
    throw new GraderInputMappingError(
      "infrastructure",
      "Evaluation and run identifiers must be non-empty strings",
    );
  }

  const targetIssues = validateEvaluationTargetConfiguration(request.configuration);
  if (targetIssues.length > 0 || !isEvaluationTargetConfiguration(request.configuration)) {
    throw new GraderInputMappingError(
      "grader",
      `Invalid target configuration: ${targetIssues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  const taskIssues = validateEvaluationTaskDefinition(request.taskDefinition);
  if (taskIssues.length > 0 || !isEvaluationTaskDefinition(request.taskDefinition)) {
    throw new GraderInputMappingError(
      "grader",
      `Invalid task definition: ${taskIssues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  const evidenceIssues = validateEvaluationObservedEvidence(request.observedEvidence);
  if (evidenceIssues.length > 0 || !isEvaluationObservedEvidence(request.observedEvidence)) {
    throw new GraderInputMappingError(
      "environment",
      `Invalid observed evidence: ${evidenceIssues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  if (!isAgentRunResult(request.agentResult)) {
    throw new GraderInputMappingError(
      "agent",
      "Agent result is missing required run outcome fields",
    );
  }

  if (!isNonEmptyString(request.environment.id)) {
    throw new GraderInputMappingError(
      "infrastructure",
      "Execution environment handle is invalid",
    );
  }

  const configuration = normalizeEvaluationTargetConfiguration(request.configuration);
  const taskDefinition = normalizeEvaluationTaskDefinition(request.taskDefinition);
  if (taskDefinition.target.key !== configuration.task.key) {
    throw new GraderInputMappingError(
      "grader",
      "Task definition key does not match the pinned target task",
    );
  }
  if (!taskDefinition.graderIds.includes(configuration.grader.id)) {
    throw new GraderInputMappingError(
      "grader",
      "Task definition does not include the pinned grader",
    );
  }

  return {
    evaluationId: request.evaluationId.trim(),
    runId: request.runId.trim(),
    taskKey: taskDefinition.target.key,
    configuration,
    taskDefinition,
    observedEvidence: normalizeEvaluationObservedEvidence(request.observedEvidence),
    agentResult: request.agentResult,
    environment: request.environment,
    execution: request.execution,
  };
}

export interface GraderResult {
  graderId: string;
  status: GraderStatus;
  expected: JsonValue;
  observed: JsonValue;
  values: Readonly<Record<string, JsonValue>>;
  durationMs: number;
  failureCategory: FailureCategory | null;
  evidence: GraderEvidence[];
  explanation: string;
}

export interface Grader {
  run(input: GraderInput): Promise<GraderResult>;
}
