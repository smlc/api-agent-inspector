import type {
  EvaluationObservedEvidence,
  EvaluationTargetConfiguration,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import type { ExecutionEnvironment } from "@api-agent-inspector/execution";
import {
  classifyAgentRunFailure,
  GraderInputMappingError,
  mapResolvedInputsToGraderInput,
} from "./index.js";
import type { GraderInput, GraderResult } from "./index.js";
import { describe, expect, it } from "vitest";

const digest = `sha256:${"a".repeat(64)}`;

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `${displayValue}:immutable`,
    digest,
    source: "fixture registry",
    owner: "fixture owner",
  };
}

const configuration: EvaluationTargetConfiguration = {
  api: pin("api-v1"),
  documentation: pin("docs-v1"),
  sdk: { packageName: "acme-sdk", version: pin("sdk-v1") },
  task: { key: "core.create-resource", definition: pin("task-v1") },
  grader: { id: "builtin.api-readiness", version: pin("grader-v1") },
  execution: {
    runtime: pin("go1.24"),
    timeoutMs: 120000,
    resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
    networkPolicy: { allowInternet: false, allowedHosts: ["api.example.com"] },
  },
};

const taskDefinition: EvaluationTaskDefinition = {
  target: {
    key: "core.create-resource",
    definition: pin("task-v1"),
  },
  instructionsTemplate: "Create the resource for {{scenario}}",
  setupCommands: ["go mod init example.com/app"],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    {
      id: "resource-created",
      kind: "api_interaction",
      description: "A resource is created through the API.",
      method: "POST",
      path: "/v1/resources",
      expectedStatusCode: 201,
    },
  ],
  fixturePaths: ["fixtures/api.json"],
  graderIds: ["builtin.api-readiness"],
};

const observedEvidence: EvaluationObservedEvidence = {
  repository: { snapshotDigest: "sha256:repository-snapshot" },
  runtime: { name: "go", version: "1.24.0" },
  dependencies: [{ name: "acme-sdk", version: "4.2.0" }],
  commands: [{ command: "go test ./...", exitCode: 0, durationMs: 1000 }],
  sdkUsage: [{ packageName: "acme-sdk", version: "4.2.0" }],
  apiInteractions: [{ method: "POST", path: "/v1/resources", statusCode: 201 }],
  artifacts: [
    {
      storage: "r2",
      key: "tenant/eval/run/repo.tar",
      contentType: "application/x-tar",
      size: 128,
      sha256: "ab".repeat(32),
      redaction: "none",
    },
  ],
};

const agentResult = {
  agentId: "codex" as const,
  status: "completed" as const,
  exitCode: 0,
  stdout: "tests passed",
  stderr: "",
  durationMs: 5000,
};

const execution = {
  assertResourceLimitsSupported: () => {},
  create: async () => ({ id: "environment-1" }),
  writeFile: async () => {},
  readFile: async () => new Uint8Array(),
  exec: async () => ({ exitCode: 0, stdout: "", stderr: "", durationMs: 0 }),
  collectArtifacts: async () => [],
  readEgressRecords: async () => ({
    records: [],
    droppedTargetApi: 0,
    droppedExternal: 0,
  }),
  destroy: async () => {},
} satisfies ExecutionEnvironment;

function request(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    evaluationId: "eval-1",
    runId: "run-1",
    configuration,
    taskDefinition,
    observedEvidence,
    agentResult,
    environment: { id: "environment-1" },
    execution,
    ...overrides,
  };
}

function gradeResourceOutcome(input: GraderInput): GraderResult {
  const outcome = input.taskDefinition.expectedOutcomes[0];
  if (outcome.kind !== "api_interaction") {
    throw new Error(
      "Resource-created expected outcome is not an API interaction",
    );
  }
  const interaction = input.observedEvidence.apiInteractions.find(
    (item) =>
      item.method === outcome.method &&
      item.path === outcome.path &&
      item.statusCode === outcome.expectedStatusCode,
  );
  const passed = interaction !== undefined;

  return {
    graderId: input.configuration.grader.id,
    status: passed ? "pass" : "fail",
    expected: { outcome: outcome.id, statusCode: outcome.expectedStatusCode },
    observed: interaction
      ? {
          method: interaction.method,
          path: interaction.path,
          statusCode: interaction.statusCode,
        }
      : null,
    values: {
      repositoryDigest:
        input.observedEvidence.repository?.snapshotDigest ?? null,
    },
    durationMs: 0,
    failureCategory: passed ? null : "api_dx",
    evidence: [
      {
        kind: outcome.kind,
        expected: {
          path: outcome.path,
          statusCode: outcome.expectedStatusCode,
        },
        observed: interaction
          ? { path: interaction.path, statusCode: interaction.statusCode }
          : null,
        artifacts: input.observedEvidence.artifacts,
      },
    ],
    explanation: passed
      ? outcome.description
      : "Expected API outcome was not observed",
  };
}

describe("graders", () => {
  it("loads", () => {
    expect(true).toBe(true);
  });

  it("maps resolved configuration, task expectations, and observations", () => {
    const input = mapResolvedInputsToGraderInput(request());

    expect(input).toMatchObject({
      evaluationId: "eval-1",
      runId: "run-1",
      taskKey: "core.create-resource",
      configuration: { api: { displayValue: "api-v1" } },
      taskDefinition: { expectedOutcomes: [{ id: "resource-created" }] },
      observedEvidence: {
        apiInteractions: [
          { method: "POST", path: "/v1/resources", statusCode: 201 },
        ],
      },
      agentResult,
      environment: { id: "environment-1" },
    });
  });

  it("provides deterministic expected and observed context to a fixture grader", () => {
    const input = mapResolvedInputsToGraderInput(request());
    const result = gradeResourceOutcome(input);

    expect(result.status).toBe("pass");
    expect(result.expected).toEqual({
      outcome: "resource-created",
      statusCode: 201,
    });
    expect(result.observed).toEqual({
      method: "POST",
      path: "/v1/resources",
      statusCode: 201,
    });
    expect(result.failureCategory).toBeNull();
  });

  it("classifies an unmet API outcome as API/DX evidence", () => {
    const input = mapResolvedInputsToGraderInput({
      ...request(),
      observedEvidence: {
        ...observedEvidence,
        apiInteractions: [],
      },
    });
    const result = gradeResourceOutcome(input);

    expect(result.status).toBe("fail");
    expect(result.failureCategory).toBe("api_dx");
  });

  it("classifies invalid target/task mapping as a grader failure", () => {
    expect(() =>
      mapResolvedInputsToGraderInput({
        ...request(),
        taskDefinition: {
          ...taskDefinition,
          target: { ...taskDefinition.target, key: "sdk.install" },
        },
      }),
    ).toThrowError(expect.objectContaining({ failureCategory: "grader" }));
  });

  it("classifies malformed evidence, agent results, and run identifiers", () => {
    expect(() =>
      mapResolvedInputsToGraderInput({ ...request(), observedEvidence: {} }),
    ).toThrowError(expect.objectContaining({ failureCategory: "environment" }));

    expect(() =>
      mapResolvedInputsToGraderInput({ ...request(), agentResult: {} }),
    ).toThrowError(expect.objectContaining({ failureCategory: "agent" }));

    expect(() =>
      mapResolvedInputsToGraderInput({ ...request(), runId: " " }),
    ).toThrowError(
      expect.objectContaining({ failureCategory: "infrastructure" }),
    );

    expect(classifyAgentRunFailure(agentResult)).toBeNull();
    expect(classifyAgentRunFailure({ ...agentResult, exitCode: 1 })).toBe(
      "agent",
    );
  });

  it("uses typed mapping errors with stable failure categories", () => {
    try {
      mapResolvedInputsToGraderInput({ ...request(), observedEvidence: {} });
    } catch (error) {
      expect(error).toBeInstanceOf(GraderInputMappingError);
      expect((error as GraderInputMappingError).failureCategory).toBe(
        "environment",
      );
      return;
    }

    throw new Error("Expected invalid evidence to fail mapping");
  });
});
