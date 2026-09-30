import type { EvaluationAgentId } from "@api-agent-inspector/shared";
import type {
  EnvironmentHandle,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";

export type AgentRunStatus = "completed" | "failed" | "timed_out" | "cancelled";

export interface AgentRunInput {
  agentId: EvaluationAgentId;
  taskKey: string;
  instructions: string;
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
