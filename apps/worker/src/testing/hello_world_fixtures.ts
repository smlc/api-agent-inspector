import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
} from "@api-agent-inspector/agents";
import type {
  Grader,
  GraderInput,
  GraderResult,
} from "@api-agent-inspector/graders";
import type {
  EvaluationConfigurationSnapshot,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";

export const helloWorldTaskKey = "core.hello-world";
export const helloWorldGraderId = "builtin.hello-world";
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
export const helloWorldGraderPin = pin("1.0.0");

export const helloWorldTaskDefinition: EvaluationTaskDefinition = {
  target: { key: helloWorldTaskKey, definition: taskDefinitionPin },
  instructionsTemplate: "Hello world task for scenario: {{scenario}}",
  setupCommands: [helloWorldSetupCommand],
  testCommands: [],
  expectedOutcomes: [
    {
      id: "hello-printed",
      description: "The agent runs inside the materialized workspace.",
      evidenceKind: "agent_run",
    },
  ],
  fixturePaths: [],
  graderIds: [helloWorldGraderId],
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
        grader: { id: helloWorldGraderId, version: helloWorldGraderPin },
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

export class HelloWorldGrader implements Grader {
  async run(input: GraderInput): Promise<GraderResult> {
    const passed =
      input.agentResult.status === "completed" &&
      input.agentResult.exitCode === 0;

    return {
      graderId: input.configuration.grader.id,
      status: passed ? "pass" : "fail",
      expected: { status: "completed", exitCode: 0 },
      observed: {
        status: input.agentResult.status,
        exitCode: input.agentResult.exitCode,
      },
      values: {},
      durationMs: 0,
      failureCategory: passed ? null : "agent",
      evidence: [
        {
          kind: "agent_run",
          expected: { exitCode: 0 },
          observed: {
            exitCode: input.agentResult.exitCode,
            stdout: input.agentResult.stdout,
          },
          artifacts: [],
        },
      ],
      explanation: passed
        ? "hello world command completed in the materialized workspace"
        : "hello world command did not complete",
    };
  }
}
