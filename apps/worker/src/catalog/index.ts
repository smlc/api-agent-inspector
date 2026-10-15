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

// Temporary scaffolding: lets a control-plane evaluation reach real Sandbox
// creation and echo a hello-world before PRO-43/PRO-46 land real harnesses.
export function createBuiltinWorkerCatalog(): BuiltinWorkerCatalog {
  return {
    taskCatalog: builtinTaskCatalog,
    graderCatalog: new Map([[builtinGraderId, builtinGraderPin]]),
    harnesses: new Map(
      evaluationAgentIds.map((agentId) => [
        agentId,
        new BuiltinHelloWorldHarness(),
      ]),
    ),
    graders: new Map([[builtinGraderId, new BuiltinHelloWorldGrader()]]),
    credentials: new BuiltinMockCredentialProvider(),
  };
}
