import type { AgentHarness } from "@api-agent-inspector/agents";
import type {
  EvaluationAgentId,
  EvaluationCredentialProvisioning,
} from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import { EvaluationRunExecutor } from "./run/index.js";
import { EvaluationRunOrchestrator } from "./run/orchestrator.js";
import { StaticEvaluationExecutionSpecificationResolver } from "./run/specification.js";
import type { ClaimedEvaluationRun } from "./run/repository.js";
import { FakeCredentialProvider } from "./testing/fake_credential_provider.js";
import { FakeApiConnectionResolver } from "./testing/fake_api_connection_resolver.js";
import { InMemoryEvaluationRunRepository } from "./testing/in_memory_evaluation_run_repository.js";
import { InMemoryExecutionEnvironment } from "./testing/in_memory_execution_environment.js";
import { RecordingArtifactStore } from "./testing/recording_artifact_store.js";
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

const agentProfileEntry: EvaluationCredentialProvisioning = {
  authMethod: "bearer_token",
  source: "agent_profile",
  credentialRef: "credref-agent-profile",
  scope: {
    tenantId,
    evaluationId: message.evaluationId,
    runId: message.runId,
  },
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
    configurationSnapshot: {
      ...helloWorldConfigurationSnapshot,
      credentialProvisioning: [agentProfileEntry],
    },
  },
  attemptId: 77,
  fencingToken: "1",
  leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
};

async function runHelloWorld() {
  const repository = new InMemoryEvaluationRunRepository({
    claimOutcome: { kind: "claimed", claim },
  });
  const execution = new InMemoryExecutionEnvironment();
  const credentials = new FakeCredentialProvider({
    [agentProfileEntry.credentialRef]: "synthetic-profile-secret",
  });
  const artifacts = new RecordingArtifactStore();
  const harnesses = new Map<EvaluationAgentId, AgentHarness>([
    ["codex", new HelloWorldHarness()],
  ]);

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials,
    apiConnections: new FakeApiConnectionResolver(),
    artifacts,
    harnesses,
    graders: new Map([[helloWorldGraderId, new HelloWorldGrader()]]),
    specificationResolver: new StaticEvaluationExecutionSpecificationResolver({
      taskCatalog: new Map([[helloWorldTaskKey, helloWorldTaskDefinition]]),
      graderCatalog: new Map([[helloWorldGraderId, helloWorldGraderPin]]),
      availableAgentIds: harnesses,
    }),
  });

  const executor = new EvaluationRunExecutor({
    repository,
    retryDispatcher: { dispatch: async () => {} },
    orchestrator,
  });

  try {
    const outcomes = await executor.consume([message]);
    return { outcomes, repository, execution, credentials, artifacts };
  } finally {
    await executor.close();
  }
}

describe("hello world run (executor -> orchestrator -> fake sandbox)", () => {
  it("materializes the workspace, runs the hello harness, grades, and cleans up", async () => {
    const { outcomes, repository, execution, credentials, artifacts } =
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
    expect(persisted?.evidence[0]?.observed).toEqual({ exitCode: 0 });
    expect(persisted?.observedEvidence).not.toBeNull();
    expect(persisted?.observedEvidence?.artifacts).toEqual([
      expect.objectContaining({
        storage: "r2",
        key: expect.stringMatching(/\/logs\/agent-stdout\.log$/),
        redaction: "none",
      }),
    ]);
    expect(artifacts.contentOf("logs/agent-stdout.log")).toContain(
      helloWorldInstructions,
    );

    expect(credentials.provisionedCredentialRefs).toEqual([
      agentProfileEntry.credentialRef,
    ]);
    expect(credentials.revokedCredentialRefs).toHaveLength(0);
  });
});
