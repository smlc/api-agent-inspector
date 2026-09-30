import type { AgentRunResult } from "@api-agent-inspector/agents";
import type {
  EnvironmentHandle,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import type {
  ArtifactReference,
  EvaluationConfigurationSnapshot,
  JsonValue,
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
  configuration: EvaluationConfigurationSnapshot;
  agentResult: AgentRunResult;
  environment: EnvironmentHandle;
  execution: ExecutionEnvironment;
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
