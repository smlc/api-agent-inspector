import { CodexAgentHarness } from "@api-agent-inspector/agents";
import type { AgentHarness } from "@api-agent-inspector/agents";
import type { Grader } from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { evaluationAgentIds } from "@api-agent-inspector/shared";
import type { EvaluationCredentialProvider } from "../credential_provider.js";
import { BuiltinHelloWorldGrader } from "./builtin_hello_world_grader.js";
import { BuiltinHelloWorldHarness } from "./builtin_hello_world_harness.js";
import { BuiltinMockCredentialProvider } from "./builtin_mock_credential_provider.js";
import {
  builtinGraderId,
  builtinGraderPin,
  builtinTaskCatalog,
} from "./builtin_task_catalog.js";

export interface BuiltinWorkerCatalog {
  taskCatalog: ReadonlyMap<string, EvaluationTaskDefinition>;
  graderCatalog: ReadonlyMap<string, ImmutableVersionPin>;
  harnesses: ReadonlyMap<EvaluationAgentId, AgentHarness>;
  graders: ReadonlyMap<string, Grader>;
  credentials: EvaluationCredentialProvider;
}

// Codex runs the real harness. The other agents keep the hello-world
// placeholder until PRO-43 lands the Claude Code harness.
export function createBuiltinWorkerCatalog(): BuiltinWorkerCatalog {
  return {
    taskCatalog: builtinTaskCatalog,
    graderCatalog: new Map([[builtinGraderId, builtinGraderPin]]),
    harnesses: new Map(
      evaluationAgentIds.map((agentId) => [
        agentId,
        agentId === "codex"
          ? new CodexAgentHarness()
          : new BuiltinHelloWorldHarness(),
      ]),
    ),
    graders: new Map([[builtinGraderId, new BuiltinHelloWorldGrader()]]),
    credentials: new BuiltinMockCredentialProvider(),
  };
}
