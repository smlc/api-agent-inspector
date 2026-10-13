import type { AgentHarness } from "@api-agent-inspector/agents";
import type {
  Artifact,
  CreateEnvironmentInput,
  EnvironmentHandle,
  ExecResult,
  ExecutionEnvironment,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import type {
  ArtifactReference,
  EvaluationAgentId,
  EvaluationRunAttemptResult,
} from "@api-agent-inspector/shared";
import { Effect, ManagedRuntime } from "effect";
import { describe, expect, it } from "vitest";
import type { ArtifactScope, ArtifactStore } from "./artifact_store.js";
import type { EvaluationCredentialProvider } from "./credential_provider.js";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import { EvaluationRunOrchestrator } from "./evaluation_run_orchestrator.js";
import { StaticEvaluationExecutionSpecificationResolver } from "./evaluation_execution_specification.js";
import type {
  ClaimedEvaluationRun,
  ClaimedRetryDispatches,
  EvaluationRunClaimOutcome,
  EvaluationRunExecutionPhase,
  EvaluationRunRepository,
} from "./evaluation_run_repository.js";
import {
  HelloWorldGrader,
  HelloWorldHarness,
  helloWorldConfigurationSnapshot,
  helloWorldGraderId,
  helloWorldGraderPin,
  helloWorldInstructions,
  helloWorldInstructionsPath,
  helloWorldTaskDefinition,
  helloWorldTaskKey,
} from "./testing/hello_world_fixtures.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const message = {
  evaluationId: "eval_123456789012345",
  tenantId,
  runId: "run_123456789012345",
  runInternalId: 101,
  attempt: 1,
};

const claim: ClaimedEvaluationRun = {
  message,
  persistedRun: {
    runId: message.runId,
    evaluationId: message.evaluationId,
    runInternalId: message.runInternalId,
    runTenantId: tenantId,
    evaluationTenantId: tenantId,
    agentId: "codex",
    taskKey: helloWorldTaskKey,
    status: "claimed",
    configurationSnapshot: helloWorldConfigurationSnapshot,
  },
  attemptId: 77,
  fencingToken: "1",
  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
};

class RecordingExecutionEnvironment
  implements ExecutionEnvironment, SecureCredentialInjector
{
  readonly files = new Map<string, string>();
  readonly commands: string[] = [];
  readonly reads: string[] = [];
  destroyed = false;
  allowInternet: boolean | undefined;

  async create(input: CreateEnvironmentInput): Promise<EnvironmentHandle> {
    this.allowInternet = input.allowInternet;
    return { id: "hello-world-env" };
  }

  async writeFile(
    _environment: EnvironmentHandle,
    path: string,
    content: string | Uint8Array,
  ): Promise<void> {
    this.files.set(
      path,
      typeof content === "string" ? content : new TextDecoder().decode(content),
    );
  }

  async readFile(
    _environment: EnvironmentHandle,
    path: string,
  ): Promise<Uint8Array> {
    this.reads.push(path);
    const content = this.files.get(path);
    if (content === undefined) {
      throw new Error(`Missing file: ${path}`);
    }
    return new TextEncoder().encode(content);
  }

  async exec(
    _environment: EnvironmentHandle,
    command: string,
  ): Promise<ExecResult> {
    this.commands.push(command);
    return {
      exitCode: 0,
      stdout: `${command}:ok`,
      stderr: "",
      durationMs: 1,
    };
  }

  async collectArtifacts(): Promise<Artifact[]> {
    return [];
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
  }

  async injectSecret(): Promise<void> {}
  async clearSecret(): Promise<void> {}
}

class RecordingRepository implements EvaluationRunRepository {
  readonly phases: EvaluationRunExecutionPhase[] = [];
  readonly results: EvaluationRunAttemptResult[] = [];

  async claim(): Promise<EvaluationRunClaimOutcome> {
    return { kind: "claimed", claim };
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
    return true;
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

class NoopArtifactStore implements ArtifactStore {
  async store(
    scope: ArtifactScope,
    artifact: Artifact,
  ): Promise<ArtifactReference> {
    return {
      storage: "r2",
      key: `${scope.runId}/${artifact.path}`,
      contentType: artifact.contentType,
      size: artifact.content.byteLength,
    };
  }
}

class RecordingCredentialProvider implements EvaluationCredentialProvider {
  provisioned = 0;
  revoked = 0;
  async provision(): Promise<void> {
    this.provisioned += 1;
  }
  async revoke(): Promise<void> {
    this.revoked += 1;
  }
}

const consume = Effect.fn("HelloWorldRun.test.consume")(function* (
  bodies: ReadonlyArray<unknown>,
) {
  const consumer = yield* EvaluationRunConsumer;
  return yield* consumer.consume(bodies);
});

async function runHelloWorld() {
  const repository = new RecordingRepository();
  const execution = new RecordingExecutionEnvironment();
  const credentials = new RecordingCredentialProvider();
  const harnesses = new Map<EvaluationAgentId, AgentHarness>([
    ["codex", new HelloWorldHarness()],
  ]);

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials,
    artifacts: new NoopArtifactStore(),
    harnesses,
    graders: new Map([[helloWorldGraderId, new HelloWorldGrader()]]),
    specificationResolver: new StaticEvaluationExecutionSpecificationResolver({
      taskCatalog: new Map([[helloWorldTaskKey, helloWorldTaskDefinition]]),
      graderCatalog: new Map([[helloWorldGraderId, helloWorldGraderPin]]),
      availableAgentIds: harnesses,
    }),
  });

  const runtime = ManagedRuntime.make(
    EvaluationRunConsumer.layer({ repository, orchestrator }),
  );
  try {
    const outcomes = await runtime.runPromise(consume([message]));
    return { outcomes, repository, execution, credentials };
  } finally {
    await runtime.dispose();
  }
}

describe("hello world run (consumer -> orchestrator -> fake sandbox)", () => {
  it("materializes the workspace, runs the hello harness, grades, and cleans up", async () => {
    const { outcomes, repository, execution, credentials } =
      await runHelloWorld();

    expect(outcomes).toEqual([{ message, outcome: "completed" }]);

    expect(repository.phases).toEqual(["provisioning", "running", "grading"]);

    expect(execution.files.get(helloWorldInstructionsPath)).toBe(
      helloWorldInstructions,
    );
    expect(execution.commands).toEqual(["echo hello", "echo hello-from-agent"]);
    expect(execution.reads).toContain(helloWorldInstructionsPath);
    expect(execution.destroyed).toBe(true);

    const [persisted] = repository.results;
    expect(persisted).toMatchObject({
      outcome: "completed",
      failureCategory: null,
      graderStatus: "pass",
    });
    expect(persisted?.evidence[0]?.observed).toMatchObject({
      stdout: expect.stringContaining(helloWorldInstructions),
    });
    expect(persisted?.observedEvidence).not.toBeNull();

    expect(credentials.provisioned).toBe(0);
    expect(credentials.revoked).toBe(0);
  });
});
