import { CodexAgentHarness } from "@api-agent-inspector/agents";
import type { AgentHarness } from "@api-agent-inspector/agents";
import type {
  EvaluationAgentId,
  EvaluationTaskDefinition,
} from "@api-agent-inspector/shared";
import { evaluationAgentIds } from "@api-agent-inspector/shared";
import type { EvaluationCredentialProvider } from "../credential_provider.js";
import { BuiltinHelloWorldHarness } from "./builtin_hello_world_harness.js";
import { BuiltinMockCredentialProvider } from "./builtin_mock_credential_provider.js";
import { builtinTaskCatalog } from "./builtin_task_catalog.js";

export interface BuiltinWorkerCatalog {
  taskCatalog: ReadonlyMap<string, EvaluationTaskDefinition>;
  harnesses: ReadonlyMap<EvaluationAgentId, AgentHarness>;
  credentials: EvaluationCredentialProvider;
}

// Codex runs the real harness. The other agents keep the hello-world
// placeholder until PRO-43 lands the Claude Code harness.
export function createBuiltinWorkerCatalog(): BuiltinWorkerCatalog {
  return {
    taskCatalog: builtinTaskCatalog,
    harnesses: new Map(
      evaluationAgentIds.map((agentId) => [
        agentId,
        agentId === "codex"
          ? new CodexAgentHarness()
          : new BuiltinHelloWorldHarness(),
      ]),
    ),
    credentials: new BuiltinMockCredentialProvider(),
  };
}
