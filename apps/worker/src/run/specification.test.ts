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
} from "./specification.js";
import type { PersistedEvaluationRun } from "./repository.js";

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

function rawPin(immutableRef: string, digest?: string): ImmutableVersionPin {
  return {
    displayValue: "pinned",
    immutableRef,
    ...(digest === undefined ? {} : { digest }),
    source: "control-plane",
    owner: "platform",
  };
}

const taskPin = pin("core.create-resource-v1");
const graderPin = pin("1.0.0");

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
      networkPolicy: {
        allowInternet: false,
        allowedHosts: ["api.example.test"],
      },
    },
  },
  tasks: [
    {
      key: taskKey,
      definition: taskPin,
      grader: { id: graderId, version: graderPin },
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
      revocation: {
        revocable: true,
        revocationRef: "revoke_run_123456789012345",
      },
      audit: { auditId: "audit_run_123456789012345" },
      injection: {
        kind: "outbound_header",
        host: "api.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
    },
  ],
};

const taskDefinition: EvaluationTaskDefinition = {
  target: { key: taskKey, definition: taskPin },
  instructionsTemplate: "Implement {{scenario}}",
  setupCommands: ["go mod download"],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    {
      id: "resource-created",
      description: "creates a resource",
      evidenceKind: "api_interaction",
    },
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

const withTaskSnapshot = (
  task: EvaluationConfigurationSnapshot["tasks"][number],
  base: EvaluationConfigurationSnapshot = snapshot,
): EvaluationConfigurationSnapshot => ({ ...base, tasks: [task] });

const catalog = (definition: EvaluationTaskDefinition = taskDefinition) =>
  new Map<string, EvaluationTaskDefinition>([[taskKey, definition]]);

const graderCatalog = () =>
  new Map<string, ImmutableVersionPin>([[graderId, graderPin]]);

const agentIds = (...ids: EvaluationAgentId[]) => new Set(ids);

const resolve = (
  run: PersistedEvaluationRun = persistedRun(),
  options: {
    catalog?: Map<string, EvaluationTaskDefinition>;
    graderCatalog?: Map<string, ImmutableVersionPin>;
    agents?: Set<EvaluationAgentId>;
  } = {},
) =>
  resolveEvaluationExecutionSpecification({
    persistedRun: run,
    taskCatalog: options.catalog ?? catalog(),
    graderCatalog: options.graderCatalog ?? graderCatalog(),
    availableAgentIds: options.agents ?? agentIds("codex"),
  });

const captureCategory = (
  fn: () => unknown,
): EvaluationSpecificationError["category"] => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(EvaluationSpecificationError);
  return (caught as EvaluationSpecificationError).category;
};

function collectKeys(value: unknown, keys: string[] = []): string[] {
  if (Array.isArray(value)) {
    value.forEach((entry) => collectKeys(entry, keys));
  } else if (value !== null && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      keys.push(key);
      collectKeys(nested, keys);
    }
  }
  return keys;
}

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

  it("maps the selected profile model into the harness manifest without secret material", () => {
    const specification = resolve(
      persistedRun({
        configurationSnapshot: {
          ...snapshot,
          agentProfiles: [
            {
              profileId: "agent_123456789012345",
              agentId: "codex",
              provider: "openai",
              model: "gpt-5",
              reasoningEffort: "high",
              credentialRef: "agentcred_123456789012345",
            },
          ],
        },
      }),
    );

    expect(specification.manifest.agentProfile).toEqual({
      profileId: "agent_123456789012345",
      provider: "openai",
      model: "gpt-5",
      reasoningEffort: "high",
    });
    expect(JSON.stringify(specification.manifest)).not.toContain(
      "provider-api-key",
    );
  });

  it("produces a specification with no credential fields anywhere", () => {
    const specification = resolve();

    expect(JSON.stringify(specification)).not.toContain(credentialRef);
    expect(JSON.stringify(specification)).not.toContain("API_CREDENTIAL");
    expect(
      collectKeys(specification).some((key) =>
        /^(credential|secret|token|password|apikey|api_key|authorization)/i.test(
          key,
        ),
      ),
    ).toBe(false);
  });

  it("fails when the run and evaluation tenants disagree", () => {
    expect(
      captureCategory(() =>
        resolve(
          persistedRun({
            evaluationTenantId: "00000000-0000-4000-8000-0000000000ff",
          }),
        ),
      ),
    ).toBe("identity_mismatch");
  });

  it("fails when the run agent is not in the snapshot", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun({ agentId: "claude-code" as EvaluationAgentId })),
      ),
    ).toBe("identity_mismatch");
  });

  it("fails when the snapshot lists no agents", () => {
    expect(
      captureCategory(() =>
        resolve(
          persistedRun({
            configurationSnapshot: { ...snapshot, agentIds: [] },
          }),
        ),
      ),
    ).toBe("identity_mismatch");
  });

  it("fails when no harness is available for the agent", () => {
    expect(
      captureCategory(() => resolve(persistedRun(), { agents: agentIds() })),
    ).toBe("unknown_harness");
  });

  it("fails when the task key is absent from the snapshot", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun({ taskKey: "core.other-task" })),
      ),
    ).toBe("unknown_task");
  });

  it("fails when the task is absent from the catalog", () => {
    expect(
      captureCategory(() => resolve(persistedRun(), { catalog: new Map() })),
    ).toBe("unknown_task");
  });

  it("fails when the catalog definition key disagrees with the run", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun(), {
          catalog: catalog({
            ...taskDefinition,
            target: { ...taskDefinition.target, key: "core.other" },
          }),
        }),
      ),
    ).toBe("identity_mismatch");
  });

  it("fails when the pinned task definition ref does not match the snapshot", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun(), {
          catalog: catalog({
            ...taskDefinition,
            target: {
              key: taskKey,
              definition: pin("core.create-resource-v2"),
            },
          }),
        }),
      ),
    ).toBe("task_pin_mismatch");
  });

  it("fails when only the immutable ref differs", () => {
    expect(
      captureCategory(() =>
        resolve(
          persistedRun({
            configurationSnapshot: withTaskSnapshot({
              key: taskKey,
              definition: rawPin("ref:snapshot"),
              grader: { id: graderId, version: graderPin },
            }),
          }),
          {
            catalog: catalog({
              ...taskDefinition,
              target: { key: taskKey, definition: rawPin("ref:catalog") },
            }),
          },
        ),
      ),
    ).toBe("task_pin_mismatch");
  });

  it("fails when the task definition digest disagrees with the snapshot", () => {
    expect(
      captureCategory(() =>
        resolve(
          persistedRun({
            configurationSnapshot: withTaskSnapshot({
              key: taskKey,
              definition: rawPin("ref:same", `sha256:${"a".repeat(64)}`),
              grader: { id: graderId, version: graderPin },
            }),
          }),
          {
            catalog: catalog({
              ...taskDefinition,
              target: {
                key: taskKey,
                definition: rawPin("ref:same", `sha256:${"b".repeat(64)}`),
              },
            }),
          },
        ),
      ),
    ).toBe("task_pin_mismatch");
  });

  it("fails when only one side of the task pin carries a digest", () => {
    expect(
      captureCategory(() =>
        resolve(
          persistedRun({
            configurationSnapshot: withTaskSnapshot({
              key: taskKey,
              definition: rawPin("ref:same", `sha256:${"a".repeat(64)}`),
              grader: { id: graderId, version: graderPin },
            }),
          }),
          {
            catalog: catalog({
              ...taskDefinition,
              target: { key: taskKey, definition: rawPin("ref:same") },
            }),
          },
        ),
      ),
    ).toBe("task_pin_mismatch");
  });

  it("fails when the snapshot repeats a task key", () => {
    expect(
      captureCategory(() =>
        resolve(
          persistedRun({
            configurationSnapshot: {
              ...snapshot,
              tasks: [
                {
                  key: taskKey,
                  definition: taskPin,
                  grader: { id: graderId, version: graderPin },
                },
                {
                  key: taskKey,
                  definition: taskPin,
                  grader: { id: graderId, version: graderPin },
                },
              ],
            },
          }),
        ),
      ),
    ).toBe("ambiguous_task");
  });

  it("fails when the pinned grader is not offered by the task definition", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun(), {
          catalog: catalog({ ...taskDefinition, graderIds: ["other.grader"] }),
        }),
      ),
    ).toBe("grader_pin_mismatch");
  });

  it("fails when the pinned grader is not registered", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun(), {
          graderCatalog: new Map<string, ImmutableVersionPin>(),
        }),
      ),
    ).toBe("unknown_grader");
  });

  it("fails when the registered grader version disagrees with the snapshot", () => {
    expect(
      captureCategory(() =>
        resolve(persistedRun(), {
          graderCatalog: new Map<string, ImmutableVersionPin>([
            [graderId, pin("2.0.0")],
          ]),
        }),
      ),
    ).toBe("grader_pin_mismatch");
  });
});
