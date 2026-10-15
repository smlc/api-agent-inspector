import type {
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";

export const builtinGraderId = "builtin.api-readiness";

export const builtinGraderPin: ImmutableVersionPin = {
  displayValue: "1.0.0",
  immutableRef: "ref:1.0.0",
  source: "builtin",
  owner: "platform",
};

export const builtinTaskKeys = [
  "core.create-resource",
  "sdk.install-and-use",
  "errors.handle-failure",
  "webhooks.handle-event",
] as const;

function taskDefinitionKeyPin(key: string): ImmutableVersionPin {
  return {
    displayValue: `${key}-v1`,
    immutableRef: `ref:${key}-v1`,
    source: "builtin",
    owner: "platform",
  };
}

function taskDefinition(key: string): EvaluationTaskDefinition {
  return {
    target: { key, definition: taskDefinitionKeyPin(key) },
    instructionsTemplate: "Placeholder sandbox task for scenario: {{scenario}}",
    setupCommands: [],
    testCommands: [],
    expectedOutcomes: [
      {
        id: "sandbox-hello-world",
        description: "The sandbox runs the placeholder hello-world command.",
        evidenceKind: "agent_run",
      },
    ],
    fixturePaths: [],
    graderIds: [builtinGraderId],
  };
}

export const builtinTaskCatalog: ReadonlyMap<string, EvaluationTaskDefinition> =
  new Map(builtinTaskKeys.map((key) => [key, taskDefinition(key)]));
