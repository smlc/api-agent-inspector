import type {
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import {
  EvaluationSpecificationError,
  resolveEvaluationExecutionSpecification,
} from "./evaluation_execution_specification.js";
import type { PersistedEvaluationRun } from "./evaluation_run_repository.js";

const evaluationId = "eval_123456789012345";
const runId = "run_123456789012345";
const tenantId = "00000000-0000-4000-8000-000000000001";
const taskKey = "core.create-resource";
const graderId = "builtin.api-readiness";
const credentialRef = "credref_run_123456789012345";

function pin(displayValue: string, digest?: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    ...(digest === undefined ? {} : { digest }),
    source: "control-plane",
    owner: "platform",
  };
}

const snapshot: EvaluationConfigurationSnapshot = {
  apiId: "api_123456789012345",
  agentIds: ["codex"],
  areaIds: ["core"],
  authentication: { method: "api_key" },
  sandbox: { url: "https://api.example.test" },
  webhook: null,
  scenario: "create a resource",
  shared: {
    api: pin("2026-08"),
    documentation: pin("2026-08-docs"),
    sdk: { packageName: "sample-sdk", version: pin("1.0.0") },
    execution: {
      runtime: pin("go1.24"),
      timeoutMs: 300000,
      resourceLimits: { cpuCores: 1, memoryMb: 512, diskMb: 1024 },
      networkPolicy: { allowInternet: false, allowedHosts: ["api.example.test"] },
    },
  },
  tasks: [
    {
      key: taskKey,
      definition: pin("core.create-resource-v1"),
      grader: { id: graderId, version: pin("1.0.0") },
    },
  ],
  credentialProvisioning: [
    {
      authMethod: "api_key",
      source: "mock",
      credentialRef,
      scope: { tenantId, evaluationId, runId },
      lifetime: {
        issuedAt: "2026-01-01T00:00:00.000Z",
        expiresAt: "2099-01-01T00:15:00.000Z",
      },
      revocation: { revocable: true, revocationRef: "revoke_run_123456789012345" },
      audit: { auditId: "audit_run_123456789012345" },
      injection: { kind: "environment", name: "API_CREDENTIAL" },
    },
  ],
};

const taskDefinition: EvaluationTaskDefinition = {
  target: { key: taskKey, definition: pin("core.create-resource-v1") },
  instructionsTemplate: "Implement {{scenario}}",
  setupCommands: ["go mod download"],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    { id: "resource-created", description: "creates a resource", evidenceKind: "api_interaction" },
  ],
  fixturePaths: ["go.mod", "server.go"],
  graderIds: [graderId],
};

const persistedRun = (
  overrides: Partial<PersistedEvaluationRun> = {},
): PersistedEvaluationRun => ({
  runId,
  evaluationId,
  runInternalId: 101,
  runTenantId: tenantId,
  evaluationTenantId: tenantId,
  agentId: "codex" as EvaluationAgentId,
  taskKey,
  status: "claimed",
  configurationSnapshot: snapshot,
  ...overrides,
});

const catalog = (definition: EvaluationTaskDefinition = taskDefinition) =>
  new Map<string, EvaluationTaskDefinition>([[taskKey, definition]]);

const agentIds = (...ids: EvaluationAgentId[]) => new Set(ids);

const resolve = (
  run: PersistedEvaluationRun = persistedRun(),
  options: {
    catalog?: Map<string, EvaluationTaskDefinition>;
    agents?: Set<EvaluationAgentId>;
  } = {},
) =>
  resolveEvaluationExecutionSpecification({
    persistedRun: run,
    taskCatalog: options.catalog ?? catalog(),
    availableAgentIds: options.agents ?? agentIds("codex"),
  });

const expectCategory = (
  fn: () => unknown,
  category: EvaluationSpecificationError["category"],
) => {
  try {
    fn();
    throw new Error("expected the specification resolution to fail");
  } catch (error) {
    expect(error).toBeInstanceOf(EvaluationSpecificationError);
    expect((error as EvaluationSpecificationError).category).toBe(category);
  }
};

describe("resolveEvaluationExecutionSpecification", () => {
  it("resolves a valid queued run into a manifest and task definition", () => {
    const specification = resolve();

    expect(specification.target).toMatchObject({
      task: { key: taskKey },
      grader: { id: graderId },
      execution: { timeoutMs: 300000, networkPolicy: { allowInternet: false } },
    });
    expect(specification.taskDefinition).toEqual(taskDefinition);
    expect(specification.manifest).toMatchObject({
      agentId: "codex",
      repository: { kind: "empty", workingDirectory: "/workspace" },
      task: {
        scenario: "Implement create a resource",
        instructionsPath: "/workspace/TASK.md",
        setupCommands: ["go mod download"],
        testCommands: ["go test ./..."],
      },
      cleanup: {
        artifactPaths: ["/workspace/go.mod", "/workspace/server.go"],
      },
    });
  });

  it("produces a specification without credential material", () => {
    const specification = resolve();
    const surface = JSON.stringify(specification);

    expect(surface).not.toContain(credentialRef);
    expect(surface).not.toContain("API_CREDENTIAL");
    expect(
      "credentialProvisioning" in
        (specification as unknown as Record<string, unknown>),
    ).toBe(false);
  });

  it("fails when the run and evaluation tenants disagree", () => {
    expectCategory(
      () =>
        resolve(
          persistedRun({
            evaluationTenantId: "00000000-0000-4000-8000-0000000000ff",
          }),
        ),
      "identity_mismatch",
    );
  });

  it("fails when the run agent is not in the snapshot", () => {
    expectCategory(
      () => resolve(persistedRun({ agentId: "claude-code" as EvaluationAgentId })),
      "identity_mismatch",
    );
  });

  it("fails when no harness is available for the agent", () => {
    expectCategory(() => resolve(persistedRun(), { agents: agentIds() }), "unknown_agent");
  });

  it("fails when the task key is absent from the snapshot", () => {
    expectCategory(
      () => resolve(persistedRun({ taskKey: "core.other-task" })),
      "unknown_task",
    );
  });

  it("fails when the task is absent from the catalog", () => {
    expectCategory(
      () => resolve(persistedRun(), { catalog: new Map() }),
      "unknown_task",
    );
  });

  it("fails when the catalog definition key disagrees with the run", () => {
    expectCategory(
      () =>
        resolve(persistedRun(), {
          catalog: catalog({ ...taskDefinition, target: { ...taskDefinition.target, key: "core.other" } }),
        }),
      "identity_mismatch",
    );
  });

  it("fails when the pinned task definition does not match the snapshot", () => {
    expectCategory(
      () =>
        resolve(persistedRun(), {
          catalog: catalog({
            ...taskDefinition,
            target: { key: taskKey, definition: pin("core.create-resource-v2") },
          }),
        }),
      "task_pin_mismatch",
    );
  });

  it("fails when the task definition digest disagrees with the snapshot", () => {
    expectCategory(
      () =>
        resolve(
          persistedRun({
            configurationSnapshot: {
              ...snapshot,
              tasks: [
                {
                  key: taskKey,
                  definition: pin("core.create-resource-v1", `sha256:${"a".repeat(64)}`),
                  grader: { id: graderId, version: pin("1.0.0") },
                },
              ],
            },
          }),
          {
            catalog: catalog({
              ...taskDefinition,
              target: {
                key: taskKey,
                definition: pin("core.create-resource-v1", `sha256:${"b".repeat(64)}`),
              },
            }),
          },
        ),
      "task_pin_mismatch",
    );
  });

  it("fails when the pinned grader is not offered by the task definition", () => {
    expectCategory(
      () =>
        resolve(persistedRun(), {
          catalog: catalog({ ...taskDefinition, graderIds: ["other.grader"] }),
        }),
      "grader_pin_mismatch",
    );
  });
});
