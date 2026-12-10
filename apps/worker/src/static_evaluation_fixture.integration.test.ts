import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
} from "@api-agent-inspector/agents";
import { mapEnvironmentManifestToAgentRun } from "@api-agent-inspector/agents";
import type { EnvironmentManifest } from "@api-agent-inspector/execution";
import type {
  EvaluationObservedEvidence,
  EvaluationTargetConfiguration,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import type { Grader, GraderInput, GraderResult } from "@api-agent-inspector/graders";
import { mapResolvedInputsToGraderInput } from "@api-agent-inspector/graders";
import { readFile } from "node:fs/promises";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { describe, expect, it } from "vitest";
import { InMemoryExecutionEnvironment } from "./testing/in_memory_execution_environment.js";

const taskKey = "core.create-resource";
const graderId = "builtin.api-readiness";
const fixtureRepositoryPath = new NodeURL(
  "./fixtures/credential-free-resource-api/",
  import.meta.url,
);

const digest = `sha256:${"a".repeat(64)}`;

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `${displayValue}:fixture-immutable-ref`,
    digest,
    source: "static-fixture",
    owner: "fixture",
  };
}

const targetConfiguration: EvaluationTargetConfiguration = {
  api: pin("resource-api-v1"),
  documentation: pin("resource-api-docs-v1"),
  sdk: { packageName: "resource-api-client", version: pin("1.0.0") },
  task: { key: taskKey, definition: pin("create-resource-v1") },
  grader: { id: graderId, version: pin("builtin-grader-v1") },
  execution: {
    runtime: pin("go1.24"),
    timeoutMs: 120000,
    resourceLimits: { cpuCores: 1, memoryMb: 512, diskMb: 1024 },
    networkPolicy: {
      allowInternet: false,
      allowedHosts: ["api.example.test"],
    },
  },
};

const taskDefinition: EvaluationTaskDefinition = {
  target: { key: taskKey, definition: pin("create-resource-v1") },
  instructionsTemplate: "Build a Go handler for this scenario: {{scenario}}",
  setupCommands: [],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    {
      id: "resource-created",
      kind: "api_interaction",
      description: "POST /v1/resources creates a resource and returns HTTP 201.",
      method: "POST",
      path: "/v1/resources",
      expectedStatusCode: 201,
    },
  ],
  fixturePaths: ["go.mod", "server.go", "server_test.go"],
  graderIds: [graderId],
};

const environmentManifest: EnvironmentManifest = {
  target: targetConfiguration,
  agentId: "codex",
  repository: { kind: "empty", workingDirectory: "/workspace" },
  task: {
    scenario: "Create a resource through POST /v1/resources",
    instructionsPath: "/workspace/TASK.md",
    setupCommands: [],
    testCommands: ["go test ./..."],
  },
  nonSecretEnvironmentVariableNames: [],
  cleanup: {
    destroyOn: ["success", "failure", "timeout", "cancellation", "retry"],
    artifactPaths: ["/workspace/server.go", "/workspace/server_test.go"],
  },
};

class StaticFixtureAgentHarness implements AgentHarness {
  constructor(
    private readonly solution: Readonly<Record<string, string>>,
    private readonly commands: ReadonlyArray<string>,
  ) {}

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    for (const [path, content] of Object.entries(this.solution)) {
      await input.execution.writeFile(
        input.environment,
        `/workspace/${path}`,
        content,
      );
    }

    let exitCode = 0;
    let stdout = "";
    let stderr = "";
    for (const command of this.commands) {
      const result = await input.execution.exec(input.environment, command, {
        cwd: "/workspace",
        timeoutMs: input.timeoutMs,
      });
      exitCode = result.exitCode;
      stdout += result.stdout;
      stderr += result.stderr;
      if (exitCode !== 0) break;
    }

    return {
      agentId: input.agentId,
      status: exitCode === 0 ? "completed" : "failed",
      exitCode,
      stdout,
      stderr,
      durationMs: 12,
    };
  }
}

class StaticResourceCreationGrader implements Grader {
  async run(input: GraderInput): Promise<GraderResult> {
    const expectedOutcome = input.taskDefinition.expectedOutcomes.find(
      (outcome) => outcome.id === "resource-created",
    );
    if (expectedOutcome === undefined) {
      throw new Error("Resource-created expected outcome is missing");
    }
    if (expectedOutcome.kind !== "api_interaction") {
      throw new Error("Resource-created expected outcome is not an API interaction");
    }

    const interaction = input.observedEvidence.apiInteractions.find(
      (item) => item.method === expectedOutcome.method &&
        item.path === expectedOutcome.path &&
        item.statusCode === expectedOutcome.expectedStatusCode,
    );
    const passed = interaction !== undefined;

    return {
      graderId: input.configuration.grader.id,
      status: passed ? "pass" : "fail",
      expected: {
        outcomeId: expectedOutcome.id,
        method: expectedOutcome.method,
        path: expectedOutcome.path,
        statusCode: expectedOutcome.expectedStatusCode,
      },
      observed: interaction
        ? {
            method: interaction.method,
            path: interaction.path,
            statusCode: interaction.statusCode,
          }
        : null,
      values: { commandCount: input.observedEvidence.commands.length },
      durationMs: 0,
      failureCategory: passed ? null : "api_dx",
      evidence: [
        {
          kind: expectedOutcome.kind,
          expected: {
            method: expectedOutcome.method,
            path: expectedOutcome.path,
            statusCode: expectedOutcome.expectedStatusCode,
          },
          observed: interaction
            ? {
                method: interaction.method,
                path: interaction.path,
                statusCode: interaction.statusCode,
              }
            : null,
          artifacts: input.observedEvidence.artifacts,
        },
      ],
      explanation: passed
        ? expectedOutcome.description
        : "No successful resource creation interaction was observed",
    };
  }
}

async function loadRepositoryFixture() {
  const [goMod, server, serverTest] = await Promise.all([
    readFile(fileURLToPath(new NodeURL("go.mod", fixtureRepositoryPath)), "utf8"),
    readFile(fileURLToPath(new NodeURL("server.go", fixtureRepositoryPath)), "utf8"),
    readFile(fileURLToPath(new NodeURL("server_test.go", fixtureRepositoryPath)), "utf8"),
  ]);

  return {
    "go.mod": goMod,
    "server.go": server,
    "server_test.go": serverTest,
  };
}

async function runStaticEvaluation() {
  const taskRegistry = new Map([[taskDefinition.target.key, taskDefinition]]);
  const resolvedTask = taskRegistry.get(environmentManifest.target.task.key);
  if (!resolvedTask) throw new Error("Task key did not resolve in fixture registry");

  const execution = new InMemoryExecutionEnvironment();
  execution.execOutcome = (command) => {
    const serverSource = execution.files.get("/workspace/server.go") ?? "";
    const testSource = execution.files.get("/workspace/server_test.go") ?? "";
    const hasPassingResourceTest =
      execution.files.has("/workspace/go.mod") &&
      command === "go test ./..." &&
      serverSource.includes("http.StatusCreated") &&
      testSource.includes("TestNewResourceHandlerCreatesResource") &&
      testSource.includes("response.Code != http.StatusCreated");
    return {
      exitCode: hasPassingResourceTest ? 0 : 1,
      stdout: hasPassingResourceTest
        ? "ok fixture.local/resource-api"
        : "resource creation test did not pass",
      stderr: "",
      durationMs: 12,
    };
  };
  const environment = await execution.create({
    evaluationId: "eval-static-1",
    runId: "run-static-1",
    attempt: 1,
    allowInternet: false,
  });
  const { input, credentialInjectionPlans } = mapEnvironmentManifestToAgentRun({
    manifest: environmentManifest,
    environment,
    execution,
  });
  const repositoryFixture = await loadRepositoryFixture();
  const agentHarness = new StaticFixtureAgentHarness(
    repositoryFixture,
    resolvedTask.testCommands,
  );
  const agentResult = await agentHarness.run(input);
  const observedEvidence: EvaluationObservedEvidence = {
    repository: { snapshotDigest: "sha256:credential-free-repository" },
    runtime: { name: "go", version: "1.24" },
    dependencies: [],
    commands: execution.commands.map((command) => ({
      command,
      exitCode: agentResult.exitCode ?? 1,
      durationMs: agentResult.durationMs,
    })),
    sdkUsage: [],
    apiInteractions: agentResult.exitCode === 0
      ? [{ method: "POST", path: "/v1/resources", statusCode: 201 }]
      : [],
    artifacts: [],
  };
  const graderInput = mapResolvedInputsToGraderInput({
    evaluationId: "eval-static-1",
    runId: "run-static-1",
    configuration: environmentManifest.target,
    taskDefinition: resolvedTask,
    observedEvidence,
    agentResult,
    environment,
    execution,
  });
  const result = await new StaticResourceCreationGrader().run(graderInput);

  return { result, agentInput: input, credentialInjectionPlans, execution };
}

describe("credential-free static evaluation fixture", () => {
  it("connects task resolution, environment, harness, observed evidence, and grader", async () => {
    const { result, agentInput, credentialInjectionPlans, execution } =
      await runStaticEvaluation();

    expect(agentInput).toMatchObject({
      taskKey,
      instructions: "Create a resource through POST /v1/resources",
      timeoutMs: 120000,
      environmentVariables: {},
    });
    expect(credentialInjectionPlans).toEqual([]);
    expect(execution.commands).toEqual(["go test ./..."]);
    expect(result).toMatchObject({
      graderId,
      status: "pass",
      failureCategory: null,
      expected: {
        outcomeId: "resource-created",
        method: "POST",
        path: "/v1/resources",
        statusCode: 201,
      },
      observed: {
        method: "POST",
        path: "/v1/resources",
        statusCode: 201,
      },
    });
  });

  it("produces the same grader output for the same fixture input", async () => {
    const first = await runStaticEvaluation();
    const second = await runStaticEvaluation();

    expect(first.result).toEqual(second.result);
  });
});
