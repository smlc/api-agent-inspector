import type {
  AgentHarness,
  AgentRunResult,
  CredentialInjectionPlan,
} from "@api-agent-inspector/agents";
import type {
  Artifact,
  CreateEnvironmentInput,
  EnvironmentHandle,
  ExecResult,
  ExecutionEnvironment,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import type { Grader, GraderResult } from "@api-agent-inspector/graders";
import type {
  ArtifactReference,
  CredentialInjectionTarget,
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationRunAttemptResult,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { ArtifactScope, ArtifactStore } from "./artifact_store.js";
import type { EvaluationCredentialProvider } from "./credential_provider.js";
import {
  EvaluationSpecificationError,
  StaticEvaluationExecutionSpecificationResolver,
} from "./evaluation_execution_specification.js";
import type { EvaluationExecutionSpecificationResolver } from "./evaluation_execution_specification.js";
import {
  EvaluationRunOrchestrationError,
  EvaluationRunOrchestrator,
  type EvaluationRunExecution,
} from "./evaluation_run_orchestrator.js";
import type {
  ClaimedEvaluationRun,
  ClaimedRetryDispatches,
  EvaluationRunClaimOutcome,
  EvaluationRunExecutionPhase,
  EvaluationRunRepository,
} from "./evaluation_run_repository.js";

const evaluationId = "eval_123456789012345";
const runId = "run_123456789012345";
const tenantId = "00000000-0000-4000-8000-000000000001";
const taskKey = "core.create-resource";
const graderId = "builtin.api-readiness";

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `ref:${displayValue}`,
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
      credentialRef: "credref_run_123456789012345",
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
      injection: { kind: "environment", name: "API_CREDENTIAL" },
    },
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
      description: "creates a resource",
      evidenceKind: "api_interaction",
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

function targetKey(target: CredentialInjectionTarget): string {
  return target.kind === "environment"
    ? `environment:${target.name}`
    : `file:${target.path}`;
}

class FakeExecutionEnvironment
  implements ExecutionEnvironment, SecureCredentialInjector
{
  readonly files = new Map<string, string>();
  readonly secrets = new Map<string, string>();
  destroyed = false;
  failDestroy = false;
  failWrite = false;
  allowInternet: boolean | undefined;
  artifacts: Artifact[] = [];
  collectError: Error | undefined;

  async create(input: CreateEnvironmentInput): Promise<EnvironmentHandle> {
    this.allowInternet = input.allowInternet;
    return { id: "fake-env" };
  }
  async writeFile(
    _environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void> {
    if (this.failWrite) throw new Error("write failed");
    this.files.set(
      path,
      typeof content === "string" ? content : new TextDecoder().decode(content),
    );
  }
  async readFile(): Promise<Uint8Array> {
    return new Uint8Array();
  }
  readonly commands: string[] = [];
  execOutcome: (command: string) => ExecResult = () => ({
    exitCode: 0,
    stdout: "",
    stderr: "",
    durationMs: 0,
  });

  async exec(
    _environment: EnvironmentHandle,
    command: string,
  ): Promise<ExecResult> {
    this.commands.push(command);
    return this.execOutcome(command);
  }
  async collectArtifacts(): Promise<Artifact[]> {
    if (this.collectError) throw this.collectError;
    return this.artifacts;
  }
  async destroy(): Promise<void> {
    if (this.failDestroy) throw new Error("destroy failed");
    this.destroyed = true;
    this.secrets.clear();
  }
  async injectSecret(
    _e: EnvironmentHandle,
    target: CredentialInjectionTarget,
    value: string,
  ): Promise<void> {
    this.secrets.set(targetKey(target), value);
  }
  async clearSecret(
    _e: EnvironmentHandle,
    target: CredentialInjectionTarget,
  ): Promise<void> {
    this.secrets.delete(targetKey(target));
  }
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

class FakeGrader implements Grader {
  constructor(private readonly outcome: GraderResult | Error) {}
  async run(): Promise<GraderResult> {
    if (this.outcome instanceof Error) throw this.outcome;
    return this.outcome;
  }
}

class FakeCredentialProvider implements EvaluationCredentialProvider {
  provisioned = 0;
  revoked = 0;
  constructor(private readonly failProvision = false) {}
  async provision(
    _plan: CredentialInjectionPlan,
    destination: { injectSecret(secretValue: string): Promise<void> },
  ): Promise<void> {
    if (this.failProvision) {
      throw new Error("provider unavailable");
    }
    this.provisioned += 1;
    await destination.injectSecret("synthetic-secret");
  }
  async revoke(): Promise<void> {
    this.revoked += 1;
  }
}

class FakeArtifactStore implements ArtifactStore {
  readonly scopes: ArtifactScope[] = [];
  async store(
    scope: ArtifactScope,
    artifact: Artifact,
  ): Promise<ArtifactReference> {
    this.scopes.push(scope);
    return {
      storage: "r2",
      key: `${scope.tenantId}/${scope.runId}/${artifact.path}`,
      contentType: artifact.contentType,
      size: artifact.content.byteLength,
    };
  }
}

class FakeRepository implements EvaluationRunRepository {
  readonly phases: EvaluationRunExecutionPhase[] = [];
  readonly results: EvaluationRunAttemptResult[] = [];
  persistResult = true;

  async claim(): Promise<EvaluationRunClaimOutcome> {
    return { kind: "claimed", claim: claimFor() };
  }
  async transitionRunPhase(
    _claim: ClaimedEvaluationRun,
    phase: EvaluationRunExecutionPhase,
  ): Promise<boolean> {
    this.phases.push(phase);
    return true;
  }
  async completeAttempt(
    _claim: ClaimedEvaluationRun,
    result: EvaluationRunAttemptResult,
  ): Promise<boolean> {
    this.results.push(result);
    return this.persistResult;
  }
  async recoverExpiredAttempts(): Promise<number> {
    return 0;
  }
  async claimPendingRetryDispatches(): Promise<ClaimedRetryDispatches> {
    return { pending: [], quarantinedOutboxIds: [] };
  }
  async markRetryDispatchPublished(): Promise<boolean> {
    return true;
  }
  async close(): Promise<void> {}
}

interface Harness {
  repository: FakeRepository;
  execution: FakeExecutionEnvironment;
  credentials: FakeCredentialProvider;
  artifacts: FakeArtifactStore;
  orchestrator: EvaluationRunOrchestrator;
}

function build(
  options: {
    agentResult?: AgentRunResult | Error;
    graderOutcome?: GraderResult | Error;
    failProvision?: boolean;
    harnesses?: Map<EvaluationAgentId, AgentHarness>;
    specificationResolver?: EvaluationExecutionSpecificationResolver;
    taskDefinition?: EvaluationTaskDefinition;
  } = {},
): Harness {
  const repository = new FakeRepository();
  const execution = new FakeExecutionEnvironment();
  const credentials = new FakeCredentialProvider(
    options.failProvision ?? false,
  );
  const artifacts = new FakeArtifactStore();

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
  });

  return { repository, execution, credentials, artifacts, orchestrator };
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
    expect(credentials.provisioned).toBe(1);
    expect(credentials.revoked).toBe(1);
    expect(execution.destroyed).toBe(true);
    expect(execution.secrets.size).toBe(0);
    expect(execution.allowInternet).toBe(false);
    expect(execution.files.get("/workspace/TASK.md")).toBe(
      "Implement create a resource",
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

    expect(executionOutcome.result.observedEvidence?.artifacts).toHaveLength(1);
    expect(
      executionOutcome.result.observedEvidence?.artifacts[0],
    ).toMatchObject({
      storage: "r2",
      contentType: "text/plain",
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

  it("materializes the workspace and runs setup commands before the agent", async () => {
    const { execution, orchestrator } = build({
      taskDefinition: {
        ...taskDefinition,
        setupCommands: ["go mod init example.com/app", "go build ./..."],
      },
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
    expect(credentials.provisioned).toBe(0);
    expect(credentials.revoked).toBe(0);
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
      reason: "execution_failed",
      failureCategory: "infrastructure",
    });
    expect(execution.destroyed).toBe(true);
    expect(execution.secrets.size).toBe(0);
    expect(credentials.revoked).toBe(1);
  });

  it("classifies a grader crash as infrastructure, keeps evidence, and still cleans up", async () => {
    const { execution, credentials, orchestrator } = build({
      graderOutcome: new Error("grader exploded"),
    });

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "execution_failed",
      failureCategory: "infrastructure",
    });
    expect(executionOutcome.result.observedEvidence).not.toBeNull();
    expect(execution.destroyed).toBe(true);
    expect(credentials.revoked).toBe(1);
  });

  it("destroys the environment when a stage fails after it is created", async () => {
    const { execution, orchestrator } = build();
    execution.failWrite = true;

    const executionOutcome = await execute(orchestrator, claimFor());

    expect(executionOutcome.result).toMatchObject({
      outcome: "failed",
      reason: "execution_failed",
      observedEvidence: null,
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
});
