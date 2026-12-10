import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
} from "@api-agent-inspector/agents";
import type { Grader, GraderResult } from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationCredentialProvisioning,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { Effect, Fiber } from "effect";
import { describe, expect, it } from "vitest";
import { maxAttemptBudgetMs } from "./execution_budget.js";
import {
  EvaluationSpecificationError,
  StaticEvaluationExecutionSpecificationResolver,
} from "./specification.js";
import type { EvaluationExecutionSpecificationResolver } from "./specification.js";
import { ApiConnectionResolutionError } from "../api_connection/api_connection_resolver.js";
import {
  EvaluationRunOrchestrationError,
  EvaluationRunOrchestrator,
  type EvaluationRunExecution,
} from "./orchestrator.js";
import type { ClaimedEvaluationRun } from "./repository.js";
import {
  FakeApiConnectionResolver,
  fakeApiConnection,
} from "../testing/fake_api_connection_resolver.js";
import { FakeCredentialProvider } from "../testing/fake_credential_provider.js";
import { InMemoryEvaluationRunRepository } from "../testing/in_memory_evaluation_run_repository.js";
import { captureRunSteps } from "../testing/effect_log_capture.js";
import { InMemoryExecutionEnvironment } from "../testing/in_memory_execution_environment.js";
import { RecordingArtifactStore } from "../testing/recording_artifact_store.js";

const evaluationId = "eval_123456789012345";
const runId = "run_123456789012345";
const tenantId = "00000000-0000-4000-8000-000000000001";
const taskKey = "core.create-resource";
const graderId = "builtin.api-readiness";
const credentialRef = "credref_run_123456789012345";

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
    source: "control-plane",
    owner: "platform",
  };
}

const agentProfileCredentialRef = "credref-agent-profile";

const agentProfileEntry: EvaluationCredentialProvisioning = {
  authMethod: "bearer_token",
  source: "agent_profile",
  credentialRef: agentProfileCredentialRef,
  scope: { tenantId, evaluationId, runId },
  lifetime: {
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2099-01-01T00:15:00.000Z",
  },
  revocation: { revocable: false },
  audit: { auditId: "agent-profile-run_123456789012345" },
  injection: {
    kind: "outbound_header",
    host: "api.openai.com",
    header: "authorization",
    prefix: "Bearer ",
  },
};

const snapshot: EvaluationConfigurationSnapshot = {
  apiId: "api_123456789012345",
  agentIds: ["codex"],
  areaIds: ["core"],
  authentication: { method: "api_key" },
  apiConnection: {
    credentialRef: "apiconn:api_123456789012345:v1",
    version: 1,
  },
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
    agentProfileEntry,
  ],
};

const taskDefinition: EvaluationTaskDefinition = {
  target: { key: taskKey, definition: pin("core.create-resource-v1") },
  instructionsTemplate: "Implement {{scenario}}",
  setupCommands: [],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    {
      id: "resource-created",
      kind: "api_interaction",
      description: "creates a resource",
      method: "POST",
      path: "/v1/resources",
      expectedStatusCode: 201,
    },
  ],
  fixturePaths: ["server.go"],
  graderIds: [graderId],
};

const claimFor = (attempt = 1): ClaimedEvaluationRun => ({
  message: {
    evaluationId,
    tenantId,
    runId,
    runInternalId: 101,
    attempt,
  },
  persistedRun: {
    runId,
    evaluationId,
    runInternalId: 101,
    runTenantId: tenantId,
    evaluationTenantId: tenantId,
    agentId: "codex",
    taskKey,
    status: "claimed",
    configurationSnapshot: snapshot,
  },
  attemptId: 44,
  fencingToken: "1",
  leaseExpiresAt: "2099-01-01T00:00:00.000Z",
});

const completedAgentResult: AgentRunResult = {
  agentId: "codex",
  status: "completed",
  exitCode: 0,
  stdout: "ok",
  stderr: "",
  durationMs: 5,
};

function graderResult(overrides: Partial<GraderResult> = {}): GraderResult {
  return {
    graderId,
    status: "pass",
    expected: { statusCode: 201 },
    observed: { statusCode: 201 },
    values: {},
    durationMs: 1,
    failureCategory: null,
    evidence: [
      {
        kind: "api_interaction",
        expected: { statusCode: 201 },
        observed: { statusCode: 201 },
        artifacts: [],
      },
    ],
    explanation: "ok",
    ...overrides,
  };
}

class FakeHarness implements AgentHarness {
  runs = 0;
  constructor(private readonly outcome: AgentRunResult | Error) {}
  async run(): Promise<AgentRunResult> {
    this.runs += 1;
    if (this.outcome instanceof Error) throw this.outcome;
    return this.outcome;
  }
}

class EgressRecordingHarness implements AgentHarness {
  constructor(
    private readonly options: {
      fail?: boolean;
      dropTarget?: boolean;
      writeWorkspaceFile?: boolean;
    } = {},
  ) {}

  async run(input: AgentRunInput): Promise<AgentRunResult> {
    const execution = input.execution as InMemoryExecutionEnvironment;
    if (this.options.writeWorkspaceFile === true) {
      await execution.writeFile(
        input.environment,
        "/workspace/result.txt",
        "done",
      );
    }
    execution.recordEgress({
      category: "target_api",
      interaction: {
        method: "POST",
        path: "/v1/items",
        statusCode: 201,
        host: "api.example.test",
        requestBody: JSON.stringify({ name: "widget" }),
        durationMs: 9,
      },
    });
    execution.recordEgress({
      category: "external",
      interaction: {
        method: "GET",
        path: "/guide?topic=***",
        statusCode: 200,
        host: "docs.example.test",
        durationMs: 4,
      },
    });
    if (this.options.dropTarget === true) {
      execution.droppedTargetApi = 2;
    }
    if (this.options.fail === true) {
      throw new Error("harness down");
    }
    return completedAgentResult;
  }
}

class FakeGrader implements Grader {
  constructor(private readonly outcome: GraderResult | Error) {}
  async run(): Promise<GraderResult> {
    if (this.outcome instanceof Error) throw this.outcome;
    return this.outcome;
  }
}

interface Harness {
  repository: InMemoryEvaluationRunRepository;
  execution: InMemoryExecutionEnvironment;
  credentials: FakeCredentialProvider;
  apiConnections: FakeApiConnectionResolver;
  artifacts: RecordingArtifactStore;
  orchestrator: EvaluationRunOrchestrator;
}

class BlockingHarness implements AgentHarness {
  started = 0;
  async run(): Promise<AgentRunResult> {
    this.started += 1;
    return new Promise<AgentRunResult>(() => undefined);
  }
}

class RenewalGatedHarness implements AgentHarness {
  constructor(private readonly renewalsObserved: () => number) {}
  async run(): Promise<AgentRunResult> {
    while (this.renewalsObserved() < 2) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    return completedAgentResult;
  }
}

function withExecutionTimeout(
  claim: ClaimedEvaluationRun,
  timeoutMs: number,
): ClaimedEvaluationRun {
  return {
    ...claim,
    persistedRun: {
      ...claim.persistedRun,
      configurationSnapshot: {
        ...snapshot,
        shared: {
          ...snapshot.shared,
          execution: { ...snapshot.shared.execution, timeoutMs },
        },
      },
    },
  };
}

function build(
  options: {
    agentResult?: AgentRunResult | Error;
    graderOutcome?: GraderResult | Error;
    failProvision?: boolean;
    credentialValues?: Record<string, string>;
    harnesses?: Map<EvaluationAgentId, AgentHarness>;
    specificationResolver?: EvaluationExecutionSpecificationResolver;
    taskDefinition?: EvaluationTaskDefinition;
    renewLeaseOutcomes?: boolean[];
    leaseDurationSeconds?: number;
    apiConnections?: FakeApiConnectionResolver;
  } = {},
): Harness {
  const repository = new InMemoryEvaluationRunRepository({
    claimOutcome: { kind: "claimed", claim: claimFor() },
    renewLeaseOutcomes: options.renewLeaseOutcomes,
  });
  const execution = new InMemoryExecutionEnvironment();
  const credentials = new FakeCredentialProvider(
    options.credentialValues ?? {
      [credentialRef]: "synthetic-secret",
      [agentProfileCredentialRef]: "agent-profile-secret",
    },
    { failAfterInjection: options.failProvision ?? false },
  );
  const artifacts = new RecordingArtifactStore();
  const apiConnections =
    options.apiConnections ?? new FakeApiConnectionResolver();

  const harnesses =
    options.harnesses ??
    new Map<EvaluationAgentId, AgentHarness>([
      ["codex", new FakeHarness(options.agentResult ?? completedAgentResult)],
    ]);

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials,
    apiConnections,
    artifacts,
    harnesses,
    graders: new Map<string, Grader>([
      [graderId, new FakeGrader(options.graderOutcome ?? graderResult())],
    ]),
    specificationResolver:
      options.specificationResolver ??
      new StaticEvaluationExecutionSpecificationResolver({
        taskCatalog: new Map<string, EvaluationTaskDefinition>([
          [taskKey, options.taskDefinition ?? taskDefinition],
        ]),
        graderCatalog: new Map([[graderId, pin("1.0.0")]]),
        availableAgentIds: harnesses,
      }),
    leaseDurationSeconds: options.leaseDurationSeconds,
  });

  return {
    repository,
    execution,
    credentials,
    apiConnections,
    artifacts,
    orchestrator,
  };
}

const execute = (
  orchestrator: EvaluationRunOrchestrator,
  claim: ClaimedEvaluationRun,
): Promise<EvaluationRunExecution> =>
  Effect.runPromise(orchestrator.execute(claim));

describe("EvaluationRunOrchestrator", () => {
  it("runs the full pipeline, persists the graded result, and cleans up", async () => {
    const { repository, execution, credentials, orchestrator } = build();

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.persisted).toBe(true);
    expect(executionOutcome.cleanupFailures).toEqual([]);
    expect(executionOutcome.result).toMatchObject({
      outcome: "completed",
      graderId,
      graderStatus: "pass",
      failureCategory: null,
    });
    expect(repository.phases).toEqual(["provisioning", "running", "grading"]);
    expect(credentials.provisionedCredentialRefs).toEqual([
      credentialRef,
      agentProfileCredentialRef,
    ]);
    expect(credentials.revokedCredentialRefs).toEqual([credentialRef]);
    expect(execution.destroyed).toBe(true);
    expect(execution.secrets.size).toBe(0);
    expect(execution.allowInternet).toBe(false);
    expect(execution.allowedHosts).toEqual(["api.example.test"]);
    expect(execution.resourceLimits).toEqual({
      cpuCores: 1,
      memoryMb: 512,
      diskMb: 1024,
    });
    expect(execution.files.get("/workspace/TASK.md")).toBe(
      "Implement create a resource",
    );
  });

  it("logs each run step under the evaluation id", async () => {
    const { orchestrator } = build();
    const logs = captureRunSteps();

    try {
      await execute(orchestrator, claimFor());
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      expect.objectContaining({
        message: "run.sandbox.created",
        evaluationId,
        runId,
        attempt: 1,
      }),
      expect.objectContaining({
        message: "run.harness.started",
        evaluationId,
        runId,
        attempt: 1,
      }),
      expect.objectContaining({
        message: "run.harness.finished",
        evaluationId,
        runId,
        attempt: 1,
      }),
      expect.objectContaining({
        message: "run.grading.finished",
        evaluationId,
        runId,
        attempt: 1,
        status: "pass",
      }),
      expect.objectContaining({
        message: "run.cleanup.finished",
        evaluationId,
        runId,
        attempt: 1,
      }),
    ]);
  });

  it("logs a failed evidence collection under the evaluation id when artifact storage is unavailable", async () => {
    const { artifacts, execution, orchestrator } = build({
      agentResult: new Error("upstream down"),
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app"],
      },
    });
    execution.artifacts = [
      {
        path: "/workspace/server.go",
        content: new TextEncoder().encode("package main"),
        contentType: "text/plain",
      },
    ];
    artifacts.failStore = new Error("r2 unavailable");
    const logs = captureRunSteps();

    let executionOutcome;
    try {
      executionOutcome = await execute(orchestrator, claimFor());
    } finally {
      logs.restore();
    }

    const evidence = executionOutcome.result.observedEvidence;
    expect(evidence?.commands).toEqual([
      { command: "go mod init example.com/app", exitCode: 0, durationMs: 0 },
    ]);
    expect(evidence?.artifacts).toEqual([]);
    expect(evidence?.artifactDiagnostics).toContainEqual({
      path: "artifacts",
      reason: "collection_failed",
    });
    expect(evidence).not.toHaveProperty("repository");
    expect(evidence).not.toHaveProperty("runtime");
    expect(logs.steps().map((step) => step.message)).toEqual([
      "run.sandbox.created",
      "run.harness.started",
      "run.evidence.failure_collection_failed",
      "run.attempt.failed",
      "run.cleanup.finished",
    ]);
    expect(logs.steps()).toContainEqual(
      expect.objectContaining({
        message: "run.evidence.failure_collection_failed",
        evaluationId,
        runId,
        attempt: 1,
        causeName: "Error",
      }),
    );
  });

  it("stores collected artifacts and records them on the observed evidence", async () => {
    const { execution, orchestrator } = build();
    execution.artifacts = [
      {
        path: "/workspace/server.go",
        content: new TextEncoder().encode("package main"),
        contentType: "text/plain",
      },
    ];

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result.observedEvidence?.artifacts).toHaveLength(2);
    expect(
      executionOutcome.result.observedEvidence?.artifacts.find((artifact) =>
        artifact.key.endsWith("/workspace/server.go"),
      ),
    ).toMatchObject({
      storage: "r2",
      contentType: "text/plain",
      redaction: "none",
    });
  });

  it("honors the execution network policy", async () => {
    const { execution, orchestrator } = build();
    const claim = claimFor();
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      shared: {
        ...snapshot.shared,
        execution: {
          ...snapshot.shared.execution,
          networkPolicy: { allowInternet: true, allowedHosts: [] },
        },
      },
    };

    await execute(orchestrator, claim);

    expect(execution.allowInternet).toBe(true);
  });

  it("drains egress records into api interactions and the egress artifact", async () => {
    const { artifacts, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new EgressRecordingHarness()],
      ]),
    });
    const claim = claimFor();
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      credentialProvisioning: snapshot.credentialProvisioning.map((entry) =>
        entry.credentialRef === credentialRef
          ? { ...entry, source: "api_connection" as const }
          : entry,
      ),
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(execution.recordedTargetHosts).toEqual(["api.example.test"]);
    expect(executionOutcome.result.observedEvidence?.apiInteractions).toEqual([
      {
        method: "POST",
        path: "/v1/items",
        statusCode: 201,
        host: "api.example.test",
        requestBody: JSON.stringify({ name: "widget" }),
        durationMs: 9,
      },
    ]);
    expect(artifacts.contentOf("logs/egress.json")).toContain(
      "docs.example.test",
    );
    expect(artifacts.contentOf("logs/egress.json")).not.toContain(
      "api.example.test",
    );
  });

  it("surfaces capped target-api drops in evidence diagnostics and the egress artifact", async () => {
    const { artifacts, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new EgressRecordingHarness({ dropTarget: true })],
      ]),
    });
    const logs = captureRunSteps();

    let executionOutcome;
    try {
      executionOutcome = await execute(orchestrator, claimFor());
    } finally {
      logs.restore();
    }

    expect(
      executionOutcome.result.observedEvidence?.artifactDiagnostics,
    ).toContainEqual({ path: "apiInteractions", reason: "collection_failed" });
    expect(
      JSON.parse(artifacts.contentOf("logs/egress.json") ?? "{}"),
    ).toMatchObject({ droppedTargetApi: 2, droppedExternal: 0 });
    expect(logs.steps()).toContainEqual(
      expect.objectContaining({
        message: "run.egress.diagnostics",
        reason: "records_capped",
        droppedTargetApi: 2,
        droppedExternal: 0,
      }),
    );
  });

  it("keeps drained egress records when artifact persistence fails", async () => {
    const { artifacts, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new EgressRecordingHarness()],
      ]),
    });
    artifacts.failStore = new Error("r2 unavailable");

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result.observedEvidence?.apiInteractions).toEqual([
      expect.objectContaining({ path: "/v1/items", statusCode: 201 }),
    ]);
  });

  it("drains egress records on the failure evidence path", async () => {
    const { orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new EgressRecordingHarness({ fail: true })],
      ]),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result.observedEvidence?.apiInteractions).toEqual([
      expect.objectContaining({ path: "/v1/items", statusCode: 201 }),
    ]);
  });

  it("logs a diagnostic and still grades when egress records are unavailable", async () => {
    const { execution, orchestrator } = build({
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app"],
      },
    });
    execution.failReadEgressRecords = true;
    const logs = captureRunSteps();

    let executionOutcome;
    try {
      executionOutcome = await execute(orchestrator, claimFor());
    } finally {
      logs.restore();
    }

    expect(executionOutcome.result.outcome).toBe("completed");
    expect(executionOutcome.result.observedEvidence?.apiInteractions).toEqual(
      [],
    );
    expect(
      executionOutcome.result.observedEvidence?.artifactDiagnostics,
    ).toContainEqual({ path: "apiInteractions", reason: "collection_failed" });
    expect(executionOutcome.result.observedEvidence?.commands).toEqual([
      { command: "go mod init example.com/app", exitCode: 0, durationMs: 0 },
    ]);
    expect(logs.steps()).toContainEqual(
      expect.objectContaining({
        message: "run.egress.diagnostics",
        evaluationId,
        runId,
        attempt: 1,
        reason: "recorder_unavailable",
      }),
    );
  });

  it("materializes the workspace and runs setup commands before the agent", async () => {
    const { execution, orchestrator } = build({
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app", "go build ./..."],
      },
    });
    execution.execOutcome = (command) => ({
      exitCode: 0,
      stdout: "",
      stderr: "",
      durationMs: command.startsWith("go mod") ? 11 : 33,
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result.outcome).toBe("completed");
    expect(execution.commands).toEqual([
      "go mod init example.com/app",
      "go build ./...",
    ]);
    expect(execution.files.get("/workspace/TASK.md")).toBe(
      "Implement create a resource",
    );
    expect(executionOutcome.result.observedEvidence?.commands).toEqual([
      { command: "go mod init example.com/app", exitCode: 0, durationMs: 11 },
      { command: "go build ./...", exitCode: 0, durationMs: 33 },
    ]);
  });

  it("assembles truthful observed evidence from setup records and recorded interactions", async () => {
    const { execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new EgressRecordingHarness({ writeWorkspaceFile: true })],
      ]),
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app --token synthetic-secret"],
      },
    });
    execution.execOutcome = () => ({
      exitCode: 0,
      stdout: "init ok",
      stderr: "",
      durationMs: 17,
    });

    const executionOutcome = await execute(orchestrator, claimFor());
    const evidence = executionOutcome.result.observedEvidence;

    expect(execution.files.get("/workspace/result.txt")).toBe("done");
    expect(evidence?.commands).toEqual([
      {
        command: "go mod init example.com/app --token [REDACTED]",
        exitCode: 0,
        durationMs: 17,
      },
    ]);
    expect(evidence?.apiInteractions).toEqual([
      expect.objectContaining({
        method: "POST",
        path: "/v1/items",
        statusCode: 201,
      }),
    ]);
    expect(evidence?.sdkUsage).toEqual([]);
    expect(evidence?.dependencies).toEqual([]);
    expect(evidence).not.toHaveProperty("repository");
    expect(evidence).not.toHaveProperty("runtime");
    expect(evidence?.artifactDiagnostics ?? []).not.toContainEqual({
      path: "apiInteractions",
      reason: "collection_failed",
    });
  });

  it("keeps failed setup command records on the failure evidence path", async () => {
    const { execution, orchestrator } = build({
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app", "go build ./..."],
      },
    });
    execution.execOutcome = (command) =>
      command.startsWith("go build")
        ? { exitCode: 3, stdout: "", stderr: "boom", durationMs: 9 }
        : { exitCode: 0, stdout: "", stderr: "", durationMs: 7 };
    execution.failReadEgressRecords = true;

    const executionOutcome = await execute(orchestrator, claimFor());
    const evidence = executionOutcome.result.observedEvidence;

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      failureCategory: "environment",
      reason: "setup_command_failed",
    });
    expect(evidence?.commands).toEqual([
      { command: "go mod init example.com/app", exitCode: 0, durationMs: 7 },
      { command: "go build ./...", exitCode: 3, durationMs: 9 },
    ]);
    expect(evidence?.sdkUsage).toEqual([]);
    expect(evidence?.apiInteractions).toEqual([]);
    expect(evidence).not.toHaveProperty("repository");
    expect(evidence).not.toHaveProperty("runtime");
    expect(evidence?.artifactDiagnostics).toContainEqual({
      path: "apiInteractions",
      reason: "collection_failed",
    });
  });

  it("keeps completed setup records when a later setup exec throws", async () => {
    const { execution, orchestrator } = build({
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app", "go build ./..."],
      },
    });
    execution.execOutcome = (command) => {
      if (command.startsWith("go build")) {
        throw new Error("sandbox timeout");
      }
      return { exitCode: 0, stdout: "", stderr: "", durationMs: 7 };
    };

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result.outcome).toBe("failed");
    expect(executionOutcome.result.observedEvidence?.commands).toEqual([
      { command: "go mod init example.com/app", exitCode: 0, durationMs: 7 },
    ]);
  });

  it("cleans up the environment when a setup command fails", async () => {
    const harness = new FakeHarness(completedAgentResult);
    const { execution, credentials, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([["codex", harness]]),
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go build ./..."],
      },
    });
    execution.execOutcome = () => ({
      exitCode: 1,
      stdout: "",
      stderr: "build failed",
      durationMs: 4,
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      failureCategory: "environment",
      reason: "setup_command_failed",
    });
    expect(execution.destroyed).toBe(true);
    expect(harness.runs).toBe(0);
    expect(credentials.provisionedCredentialRefs).toHaveLength(0);
    expect(credentials.revokedCredentialRefs).toHaveLength(0);
  });

  it("classifies a failing grader as an agent-independent failure", async () => {
    const { orchestrator } = build({
      graderOutcome: graderResult({
        status: "fail",
        failureCategory: "api_dx",
      }),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      failureCategory: "api_dx",
      graderStatus: "fail",
    });
  });

  it("classifies a harness error as infrastructure and still cleans up", async () => {
    const { execution, credentials, orchestrator } = build({
      agentResult: new Error("harness exploded"),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "execution_failed: harness exploded",
      failureCategory: "infrastructure",
    });
    expect(execution.destroyed).toBe(true);
    expect(execution.secrets.size).toBe(0);
    expect(credentials.revokedCredentialRefs).toHaveLength(1);
  });

  it("classifies a grader crash as infrastructure, keeps evidence, and still cleans up", async () => {
    const { execution, credentials, orchestrator } = build({
      graderOutcome: new Error("grader exploded"),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "execution_failed: grader exploded",
      failureCategory: "infrastructure",
    });
    expect(executionOutcome.result.observedEvidence).not.toBeNull();
    expect(execution.destroyed).toBe(true);
    expect(credentials.revokedCredentialRefs).toHaveLength(1);
  });

  it("destroys the environment when a stage fails after it is created", async () => {
    const { execution, orchestrator } = build();
    execution.failWrite = true;

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "execution_failed: write failed",
      observedEvidence: {
        artifacts: [],
        artifactDiagnostics: [
          { path: "/workspace/server.go", reason: "collection_failed" },
        ],
      },
    });
    expect(execution.destroyed).toBe(true);
  });

  it("classifies a credential provisioning failure as an environment failure", async () => {
    const { orchestrator } = build({ failProvision: true });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "credential_provider_failed",
      failureCategory: "environment",
    });
  });

  it("records cleanup failures without replacing the original outcome", async () => {
    const { execution, orchestrator } = build();
    execution.failDestroy = true;

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result.outcome).toBe("completed");
    expect(executionOutcome.cleanupFailures).toEqual(["environment"]);
  });

  it("reports a superseded persistence without inventing an outcome", async () => {
    const { repository, orchestrator } = build();
    repository.persistResult = false;

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.persisted).toBe(false);
    expect(executionOutcome.result.outcome).toBe("completed");
  });

  it("fails closed when no agent harness is registered", async () => {
    const { repository, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>(),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "specification_unknown_harness",
      failureCategory: "configuration",
    });
    expect(repository.phases).toEqual([]);
    expect(execution.destroyed).toBe(false);
  });

  it("records a specification rejection as a configuration failure", async () => {
    const { repository, orchestrator } = build({
      specificationResolver: {
        resolve: () => {
          throw new EvaluationSpecificationError("grader_pin_mismatch");
        },
      },
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "specification_grader_pin_mismatch",
      failureCategory: "configuration",
    });
    expect(repository.phases).toEqual([]);
  });

  it("propagates unexpected specification resolver errors", async () => {
    const { orchestrator } = build({
      specificationResolver: {
        resolve: () => {
          throw new Error("resolver exploded");
        },
      },
    });

    const error = await Effect.runPromise(
      Effect.flip(orchestrator.execute(claimFor())),
    );

    expect(error).toBeInstanceOf(EvaluationRunOrchestrationError);
    expect(error.cause).toMatchObject({ message: "resolver exploded" });
  });

  it("renews the lease while the agent runs and stops renewing at completion", async () => {
    let renewalsObserved = (): number => 0;
    const { repository, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new RenewalGatedHarness(() => renewalsObserved())],
      ]),
      leaseDurationSeconds: 1,
    });
    renewalsObserved = () => repository.renewLeaseCalls.length;

    const executionOutcome = await execute(orchestrator, claimFor());
    const renewalsAtCompletion = repository.renewLeaseCalls.length;
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(executionOutcome).toMatchObject({
      persisted: true,
      result: { outcome: "completed" },
    });
    expect(renewalsAtCompletion).toBeGreaterThanOrEqual(2);
    expect(repository.renewLeaseCalls.length).toBe(renewalsAtCompletion);
    expect(repository.renewLeaseCalls[0]).toMatchObject({
      leaseDurationSeconds: 1,
      claim: { attemptId: 44, fencingToken: "1" },
    });
    expect(execution.destroyed).toBe(true);
  });

  it("stops the agent and persists nothing when the lease renewal is rejected", async () => {
    const { repository, execution, credentials, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new BlockingHarness()],
      ]),
      renewLeaseOutcomes: [false],
      leaseDurationSeconds: 1,
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.persisted).toBe(false);
    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "lease_lost",
      failureCategory: "infrastructure",
    });
    expect(repository.results).toEqual([]);
    expect(repository.phases).toEqual(["provisioning", "running"]);
    expect(execution.destroyed).toBe(true);
    expect(credentials.revokedCredentialRefs).toHaveLength(1);
  });

  it("writes no artifacts once the lease is lost", async () => {
    const { artifacts, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([
        ["codex", new BlockingHarness()],
      ]),
      renewLeaseOutcomes: [false],
      leaseDurationSeconds: 1,
    });
    execution.artifacts = [
      {
        path: "/workspace/server.go",
        content: new TextEncoder().encode("package main"),
        contentType: "text/plain",
      },
    ];

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.persisted).toBe(false);
    expect(executionOutcome.result).toMatchObject({ reason: "lease_lost" });
    expect(artifacts.stored).toEqual([]);
  });

  it("times out at the execution budget, stops the agent, and persists a timed-out attempt", async () => {
    const harness = new BlockingHarness();
    const { repository, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([["codex", harness]]),
    });

    const executionOutcome = await execute(
      orchestrator,
      withExecutionTimeout(claimFor(), 50),
    );

    expect(harness.started).toBe(1);
    expect(executionOutcome.persisted).toBe(true);
    expect(executionOutcome.result).toMatchObject({
      outcome: "timed_out",
      reason: "attempt_timed_out",
      failureCategory: "infrastructure",
      observedEvidence: {
        artifactDiagnostics: [
          { path: "/workspace/server.go", reason: "collection_failed" },
        ],
      },
    });
    expect(repository.results).toHaveLength(1);
    expect(repository.phases).not.toContain("grading");
    expect(execution.destroyed).toBe(true);
  });

  it("cancels the agent and persists a cancelled attempt when the attempt is interrupted", async () => {
    const harness = new BlockingHarness();
    const { repository, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([["codex", harness]]),
    });

    const fiber = Effect.runFork(orchestrator.execute(claimFor()));
    while (harness.started === 0) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    await Effect.runPromise(Fiber.interrupt(fiber));

    expect(execution.destroyed).toBe(true);
    expect(repository.results).toEqual([
      expect.objectContaining({
        outcome: "cancelled",
        reason: "attempt_cancelled",
        failureCategory: "infrastructure",
      }),
    ]);
  });

  it("fails closed before provisioning when the execution timeout exceeds the attempt budget", async () => {
    const harness = new BlockingHarness();
    const { repository, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([["codex", harness]]),
    });

    const executionOutcome = await execute(
      orchestrator,
      withExecutionTimeout(claimFor(), maxAttemptBudgetMs + 1),
    );

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "specification_timeout_exceeds_attempt_budget",
      failureCategory: "configuration",
    });
    expect(harness.started).toBe(0);
    expect(repository.phases).toEqual([]);
    expect(repository.renewLeaseCalls).toEqual([]);
    expect(execution.allowInternet).toBeUndefined();
  });

  it("fails closed before provisioning when resource limits exceed the largest sandbox", async () => {
    const harness = new BlockingHarness();
    const { repository, execution, orchestrator } = build({
      harnesses: new Map<EvaluationAgentId, AgentHarness>([["codex", harness]]),
    });
    const claim = claimFor();
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      shared: {
        ...snapshot.shared,
        execution: {
          ...snapshot.shared.execution,
          resourceLimits: { cpuCores: 8, memoryMb: 1024, diskMb: 1024 },
        },
      },
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "specification_resource_limits_unsupported",
      failureCategory: "configuration",
    });
    expect(harness.started).toBe(0);
    expect(repository.phases).toEqual([]);
    expect(execution.resourceLimits).toBeUndefined();
  });

  it("routes credentials through the outbound handler when the snapshot asks for it", async () => {
    const { execution, credentials, orchestrator } = build();
    const claim = claimFor();
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      credentialProvisioning: snapshot.credentialProvisioning.map((entry) =>
        entry.source === "agent_profile"
          ? entry
          : {
              ...entry,
              injection: {
                kind: "outbound_header" as const,
                host: "api.example.test",
                header: "authorization",
                prefix: "Bearer ",
              },
            },
      ),
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(executionOutcome.result).toMatchObject({ outcome: "completed" });
    expect(execution.outboundCredentialTargets).toEqual([
      {
        host: "api.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
      {
        host: "api.openai.com",
        header: "authorization",
        prefix: "Bearer ",
      },
    ]);
    expect(execution.outboundInjections).toEqual(
      new Map([
        ["outbound_header:api.example.test:authorization", "synthetic-secret"],
        [
          "outbound_header:api.openai.com:authorization",
          "agent-profile-secret",
        ],
      ]),
    );
    expect(execution.secrets.size).toBe(0);
    expect(execution.outboundCredentials.size).toBe(0);
    expect(credentials.provisionedCredentialRefs).toEqual([
      credentialRef,
      agentProfileCredentialRef,
    ]);
  });

  it("injects and clears every outbound credential a run carries", async () => {
    const { execution, credentials, orchestrator } = build({
      credentialValues: {
        [credentialRef]: "synthetic-secret",
        "credref-openai": "openai-secret",
        [agentProfileCredentialRef]: "agent-profile-secret",
      },
    });
    const claim = claimFor();
    const [first] = snapshot.credentialProvisioning;
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      credentialProvisioning: [
        {
          ...first,
          injection: {
            kind: "outbound_header" as const,
            host: "api.example.test",
            header: "authorization",
            prefix: "Bearer ",
          },
        },
        {
          ...first,
          credentialRef: "credref-openai",
          revocation: { revocable: true, revocationRef: "revoke-openai" },
          audit: { auditId: "audit-openai" },
          injection: {
            kind: "outbound_header" as const,
            host: "api.openai.example.test",
            header: "authorization",
            prefix: "Bearer ",
          },
        },
        agentProfileEntry,
      ],
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(executionOutcome.result).toMatchObject({ outcome: "completed" });
    expect(execution.outboundCredentialTargets).toEqual([
      {
        host: "api.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
      {
        host: "api.openai.example.test",
        header: "authorization",
        prefix: "Bearer ",
      },
      {
        host: "api.openai.com",
        header: "authorization",
        prefix: "Bearer ",
      },
    ]);
    expect(execution.outboundInjections).toEqual(
      new Map([
        ["outbound_header:api.example.test:authorization", "synthetic-secret"],
        [
          "outbound_header:api.openai.example.test:authorization",
          "openai-secret",
        ],
        [
          "outbound_header:api.openai.com:authorization",
          "agent-profile-secret",
        ],
      ]),
    );
    expect(execution.secrets.size).toBe(0);
    expect(execution.outboundCredentials.size).toBe(0);
    expect(credentials.provisionedCredentialRefs).toEqual([
      credentialRef,
      "credref-openai",
      agentProfileCredentialRef,
    ]);
  });

  it("fails a run without an agent profile before the sandbox is created", async () => {
    const { repository, execution, credentials, orchestrator } = build();
    const claim = claimFor();
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      credentialProvisioning: snapshot.credentialProvisioning.filter(
        (entry) => entry.source !== "agent_profile",
      ),
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "agent_profile_missing",
      failureCategory: "configuration",
    });
    expect(execution.createCount).toBe(0);
    expect(credentials.provisionedCredentialRefs).toEqual([]);
    expect(repository.phases).toEqual([]);
  });

  it.each([
    ["host", { host: "api.anthropic.com" }],
    ["header", { header: "x-api-key" }],
    ["prefix", { prefix: undefined }],
  ] as const)(
    "fails a run whose agent profile %s does not match the harness",
    async (_field, override) => {
      const { execution, credentials, orchestrator } = build();
      const claim = claimFor();
      claim.persistedRun.configurationSnapshot = {
        ...snapshot,
        credentialProvisioning: [
          {
            ...agentProfileEntry,
            injection: { ...agentProfileEntry.injection, ...override },
          },
        ],
      };

      const executionOutcome = await execute(orchestrator, claim);

      expect(executionOutcome.result).toMatchObject({
        outcome: "failed",
        reason: "agent_profile_mismatch",
        failureCategory: "configuration",
      });
      expect(execution.createCount).toBe(0);
      expect(credentials.provisionedCredentialRefs).toEqual([]);
    },
  );

  it("clears the agent profile credential from the sandbox after a harness failure", async () => {
    const { execution, credentials, orchestrator } = build({
      agentResult: new Error("harness exploded"),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      failureCategory: "infrastructure",
    });
    expect(credentials.provisionedCredentialRefs).toContain(
      agentProfileCredentialRef,
    );
    expect(execution.outboundCredentials.size).toBe(0);
    expect(execution.secrets.size).toBe(0);
    expect(execution.destroyed).toBe(true);
  });

  it.each([
    ["connection_missing", "configuration"],
    ["connection_revoked", "configuration"],
    ["connection_insecure", "configuration"],
    ["connection_host_mismatch", "configuration"],
    ["connection_unreadable", "infrastructure"],
  ] as const)(
    "fails %s before the sandbox is created",
    async (reason, failureCategory) => {
      const {
        repository,
        execution,
        credentials,
        apiConnections,
        orchestrator,
      } = build({ apiConnections: new FakeApiConnectionResolver(reason) });

      const executionOutcome = await execute(orchestrator, claimFor());

      expect(executionOutcome.persisted).toBe(true);
      expect(executionOutcome.result).toMatchObject({
        outcome: "failed",
        reason,
        failureCategory,
      });
      expect(apiConnections.calls).toEqual([
        { tenantId, credentialRef: "apiconn:api_123456789012345:v1" },
      ]);
      expect(execution.createCount).toBe(0);
      expect(credentials.provisionedCredentialRefs).toEqual([]);
      expect(repository.phases).toEqual([]);
    },
  );

  it("logs the connection failure mode and cause name without secret material", async () => {
    const { orchestrator } = build({
      apiConnections: new FakeApiConnectionResolver(
        new ApiConnectionResolutionError(
          "connection_unreadable",
          "decrypt_failed",
          new DOMException("decrypt failed", "OperationError"),
        ),
      ),
    });
    const logs = captureRunSteps();

    try {
      await execute(orchestrator, claimFor());
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      expect.objectContaining({
        message: "run.connection.rejected",
        evaluationId,
        runId,
        attempt: 1,
        reason: "connection_unreadable",
        failureMode: "decrypt_failed",
        causeName: "OperationError",
      }),
    ]);
    expect(JSON.stringify(logs.steps())).not.toContain(
      "synthetic-connection-token",
    );
  });

  it("logs a null failure mode for connection configuration problems", async () => {
    const { orchestrator } = build({
      apiConnections: new FakeApiConnectionResolver("connection_revoked"),
    });
    const logs = captureRunSteps();

    try {
      await execute(orchestrator, claimFor());
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      expect.objectContaining({
        message: "run.connection.rejected",
        reason: "connection_revoked",
        failureMode: null,
        causeName: null,
      }),
    ]);
  });

  it("refuses connection headers when the saved host differs from the injection host", async () => {
    const { execution, credentials, orchestrator } = build({
      apiConnections: new FakeApiConnectionResolver({
        ...fakeApiConnection,
        sandboxUrl: "https://other.example.test",
      }),
    });
    const claim = claimFor();
    const [template] = snapshot.credentialProvisioning;
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      credentialProvisioning: [
        {
          ...template,
          source: "api_connection" as const,
          credentialRef: "apiconn:api_123456789012345:v1",
          lifetime: { issuedAt: "2026-01-01T00:00:00.000Z" },
          revocation: { revocable: false },
          audit: { auditId: `api_connection_${runId}_authorization` },
          injection: {
            kind: "outbound_header" as const,
            host: "api.example.test",
            header: "authorization",
          },
        },
        agentProfileEntry,
      ],
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "connection_host_mismatch",
      failureCategory: "configuration",
    });
    expect(execution.createCount).toBe(0);
    expect(credentials.provisionedCredentialRefs).toEqual([]);
  });

  it("injects each connection header toward the sandbox host only", async () => {
    const { execution, credentials, orchestrator } = build();
    const claim = claimFor();
    const [template] = snapshot.credentialProvisioning;
    claim.persistedRun.configurationSnapshot = {
      ...snapshot,
      credentialProvisioning: [
        ...["authorization", "x-workspace-id"].map((header) => ({
          ...template,
          source: "api_connection" as const,
          credentialRef: "apiconn:api_123456789012345:v1",
          lifetime: { issuedAt: "2026-01-01T00:00:00.000Z" },
          revocation: { revocable: false },
          audit: { auditId: `api_connection_${runId}_${header}` },
          injection: {
            kind: "outbound_header" as const,
            host: "api.example.test",
            header,
          },
        })),
        agentProfileEntry,
      ],
    };

    const executionOutcome = await execute(orchestrator, claim);

    expect(executionOutcome.result).toMatchObject({ outcome: "completed" });
    expect(execution.outboundCredentialTargets).toEqual([
      { host: "api.example.test", header: "authorization" },
      { host: "api.example.test", header: "x-workspace-id" },
      { host: "api.openai.com", header: "authorization", prefix: "Bearer " },
    ]);
    expect(execution.outboundInjections).toEqual(
      new Map([
        [
          "outbound_header:api.example.test:authorization",
          "Bearer synthetic-connection-token",
        ],
        [
          "outbound_header:api.example.test:x-workspace-id",
          "synthetic-workspace",
        ],
        [
          "outbound_header:api.openai.com:authorization",
          "agent-profile-secret",
        ],
      ]),
    );
    expect(credentials.provisionedCredentialRefs).toEqual([
      agentProfileCredentialRef,
    ]);
    expect(execution.secrets.size).toBe(0);
    expect(execution.outboundCredentials.size).toBe(0);
    for (const content of execution.files.values()) {
      expect(content).not.toContain("synthetic-connection-token");
      expect(content).not.toContain("synthetic-workspace");
    }
  });
});
