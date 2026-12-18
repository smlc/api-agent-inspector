import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
} from "@api-agent-inspector/agents";
import type {
  EvaluationConfigurationSnapshot,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";

export const helloWorldTaskKey = "core.hello-world";
export const helloWorldScenario = "print a greeting";
export const helloWorldInstructionsPath = "/workspace/TASK.md";
export const helloWorldInstructions =
  "Hello world task for scenario: print a greeting";
export const helloWorldSetupCommand = "echo hello";
export const helloWorldAgentCommand = "echo hello-from-agent";

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: "fixture",
    owner: "platform",
  };
}

const taskDefinitionPin = pin("core.hello-world-v1");

export const helloWorldTaskDefinition: EvaluationTaskDefinition = {
  target: { key: helloWorldTaskKey, definition: taskDefinitionPin },
  instructionsTemplate: "Hello world task for scenario: {{scenario}}",
  setupCommands: [helloWorldSetupCommand],
  testCommands: [],
  fixturePaths: [],
};

export const helloWorldConfigurationSnapshot: EvaluationConfigurationSnapshot =
  {
    apiId: "api_hello_world_00000001",
    agentIds: ["codex"],
    areaIds: ["core"],
    authentication: { method: "api_key" },
    apiConnection: { credentialRef: "apiconn:api_hello_world_00000001:v1", version: 1 },
    sandbox: { url: "https://hello.example.test" },
    webhook: null,
    scenario: helloWorldScenario,
    shared: {
      api: pin("2026-08"),
      documentation: pin("2026-08-docs"),
      sdk: { packageName: "hello-sdk", version: pin("1.0.0") },
      execution: {
        runtime: pin("go1.24"),
        timeoutMs: 300000,
        resourceLimits: { cpuCores: 1, memoryMb: 512, diskMb: 1024 },
        networkPolicy: {
          allowInternet: true,
          allowedHosts: [],
        },
      },
    },
    tasks: [
      {
        key: helloWorldTaskKey,
        definition: taskDefinitionPin,
      },
    ],
    credentialProvisioning: [],
  };

export class HelloWorldHarness implements AgentHarness {
  async run(input: AgentRunInput): Promise<AgentRunResult> {
    const instructions = new TextDecoder().decode(
      await input.execution.readFile(
        input.environment,
        helloWorldInstructionsPath,
      ),
    );
    const result = await input.execution.exec(
      input.environment,
      helloWorldAgentCommand,
      { cwd: "/workspace", timeoutMs: input.timeoutMs },
    );

    return {
      agentId: input.agentId,
      status: result.exitCode === 0 ? "completed" : "failed",
      exitCode: result.exitCode,
      stdout: `${instructions}\n${result.stdout}`,
      stderr: result.stderr,
      durationMs: result.durationMs,
    };
  }
}
