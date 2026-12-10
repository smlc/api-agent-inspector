import type { AgentHarness, AgentRunResult } from "@api-agent-inspector/agents";
import type {
  Grader,
  GraderInput,
  GraderResult,
} from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationCredentialProvisioning,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { validateEvaluationRunAttemptResult } from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type { ResolvedApiConnection } from "../api_connection/api_connection_resolver.js";
import { FakeApiConnectionResolver } from "../testing/fake_api_connection_resolver.js";
import { FakeCredentialProvider } from "../testing/fake_credential_provider.js";
import { InMemoryEvaluationRunRepository } from "../testing/in_memory_evaluation_run_repository.js";
import { InMemoryExecutionEnvironment } from "../testing/in_memory_execution_environment.js";
import { RecordingArtifactStore } from "../testing/recording_artifact_store.js";
import { captureRunSteps } from "../testing/effect_log_capture.js";
import { EvaluationRunOrchestrator } from "./orchestrator.js";
import type { ClaimedEvaluationRun } from "./repository.js";
import { StaticEvaluationExecutionSpecificationResolver } from "./specification.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const evaluationId = "eval_123456789012345";
const runId = "run_123456789012345";
const taskKey = "core.create-resource";
const graderId = "builtin.api-readiness";
const connectionRef = "apiconn:api_123456789012345:v1";
const profileRef = "credref-agent-profile";
const scope = { tenantId, evaluationId, runId };

const connectionSecret = "conn-secret-token";
const workspaceSecret = "workspace-secret-value";
const profileSecret = "profile-secret-value";
const planted = [connectionSecret, workspaceSecret, profileSecret];
const profileSecretBase64 = Buffer.from(profileSecret).toString("base64");

const pin = (displayValue: string): ImmutableVersionPin => ({
  displayValue,
  immutableRef: `ref:${displayValue}`,
  source: "control-plane",
  owner: "platform",
});

const connectionEntry = (header: string): EvaluationCredentialProvisioning => ({
  authMethod: "api_key",
  source: "api_connection",
  credentialRef: connectionRef,
  scope,
  lifetime: { issuedAt: "2026-01-01T00:00:00.000Z" },
  revocation: { revocable: false },
  audit: { auditId: `api_connection_${runId}_${header}` },
  injection: {
    kind: "outbound_header",
    host: "api.example.test",
    header,
  },
});

const agentProfileEntry: EvaluationCredentialProvisioning = {
  authMethod: "bearer_token",
  source: "agent_profile",
  credentialRef: profileRef,
  scope,
  lifetime: {
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2099-01-01T00:15:00.000Z",
  },
  revocation: { revocable: false },
  audit: { auditId: `agent-profile-${runId}` },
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
  apiConnection: { credentialRef: connectionRef, version: 1 },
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
    connectionEntry("authorization"),
    connectionEntry("x-workspace-id"),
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
  fixturePaths: ["server.go", "logo.png", "config.txt", "missing.txt"],
  graderIds: [graderId],
};

const connection: ResolvedApiConnection = {
  sandboxUrl: "https://api.example.test",
  headers: [
    { name: "Authorization", value: `Bearer ${connectionSecret}` },
    { name: "X-Workspace-Id", value: workspaceSecret },
  ],
};

const claim: ClaimedEvaluationRun = {
  message: { evaluationId, tenantId, runId, runInternalId: 101, attempt: 1 },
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
};

function leakyAgentResult(): AgentRunResult {
  return {
    agentId: "codex",
    status: "completed",
    exitCode: 0,
    stdout: `upstream said Bearer ${connectionSecret} and ${profileSecret}`,
    stderr: `curl -H "x-workspace-id: ${workspaceSecret}" failed`,
    durationMs: 5,
  };
}

class EchoingHarness implements AgentHarness {
  constructor(private readonly outcome: AgentRunResult | Error) {}
  async run(): Promise<AgentRunResult> {
    if (this.outcome instanceof Error) throw this.outcome;
    return this.outcome;
  }
}

class EchoingGrader implements Grader {
  async run(input: GraderInput): Promise<GraderResult> {
    return {
      graderId,
      status: "pass",
      expected: { exitCode: 0 },
      observed: { exitCode: input.agentResult.exitCode },
      values: {},
      durationMs: 1,
      failureCategory: null,
      evidence: [
        {
          kind: "api_interaction",
          expected: { exitCode: 0 },
          observed: { stdout: input.agentResult.stdout },
          artifacts: [],
        },
      ],
      explanation: `grader saw ${workspaceSecret}`,
    };
  }
}

function pngWithSecretInMetadata(secret: string): Uint8Array {
  return new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    0x00,
    0x00,
    0x00,
    0x00,
    ...new TextEncoder().encode(`tEXt Comment\0${secret}`),
  ]);
}

function setup(options: { agent: AgentRunResult | Error; failStore?: Error }) {
  const repository = new InMemoryEvaluationRunRepository({
    claimOutcome: { kind: "claimed", claim },
  });
  const execution = new InMemoryExecutionEnvironment();
  execution.artifacts = [
    {
      path: "/workspace/server.go",
      content: new TextEncoder().encode(
        `const key = "${connectionSecret}"\nconst next = "ok"`,
      ),
      contentType: "text/plain",
    },
    {
      path: "/workspace/logo.png",
      content: pngWithSecretInMetadata(profileSecret),
      contentType: "image/png",
    },
    {
      path: "/workspace/config.txt",
      content: new TextEncoder().encode(`blob=${profileSecretBase64}`),
      contentType: "text/plain",
    },
  ];
  const artifacts = new RecordingArtifactStore();
  artifacts.failStore = options.failStore;
  const harnesses = new Map<EvaluationAgentId, AgentHarness>([
    ["codex", new EchoingHarness(options.agent)],
  ]);

  const orchestrator = new EvaluationRunOrchestrator({
    repository,
    execution,
    credentialInjector: execution,
    credentials: new FakeCredentialProvider({
      [profileRef]: profileSecret,
    }),
    apiConnections: new FakeApiConnectionResolver(connection),
    artifacts,
    harnesses,
    graders: new Map([[graderId, new EchoingGrader()]]),
    specificationResolver: new StaticEvaluationExecutionSpecificationResolver({
      taskCatalog: new Map([[taskKey, taskDefinition]]),
      graderCatalog: new Map([[graderId, pin("1.0.0")]]),
      availableAgentIds: harnesses,
    }),
  });

  return { repository, execution, artifacts, orchestrator };
}

function expectNoSecrets(surface: string) {
  for (const secret of [...planted, profileSecretBase64]) {
    expect(surface).not.toContain(secret);
  }
}

describe("evidence redaction across persisted surfaces", () => {
  it("keeps planted secrets out of results, stored artifacts, and logs on success", async () => {
    const { repository, artifacts, orchestrator } = setup({
      agent: leakyAgentResult(),
    });
    const logs = captureRunSteps();

    let outcome;
    try {
      outcome = await Effect.runPromise(orchestrator.execute(claim));
    } finally {
      logs.restore();
    }

    expect(outcome.result.outcome).toBe("completed");
    expectNoSecrets(JSON.stringify(repository.results));
    expectNoSecrets(JSON.stringify(logs.steps()));
    for (const stored of artifacts.stored) {
      expectNoSecrets(new TextDecoder().decode(stored.artifact.content));
    }

    const persisted = repository.results[0];
    expect(persisted?.evidence[0]?.observed).toMatchObject({
      stdout: expect.stringContaining("[REDACTED]"),
    });
    expect(artifacts.contentOf("logs/agent-stdout.log")).toContain(
      "[REDACTED]",
    );
    expect(artifacts.contentOf("logs/agent-stderr.log")).toContain(
      "[REDACTED]",
    );
    expect(artifacts.contentOf("workspace/server.go")).toContain("[REDACTED]");
    expect(validateEvaluationRunAttemptResult(persisted)).toEqual([]);
    expect(persisted?.observedEvidence?.artifactDiagnostics).toEqual([
      { path: "/workspace/logo.png", reason: "binary_not_sanitizable" },
      { path: "/workspace/config.txt", reason: "encoded_secret_detected" },
      { path: "/workspace/missing.txt", reason: "collection_failed" },
    ]);
  });

  it("keeps secrets out of failure reasons, failure logs, and failed-attempt evidence", async () => {
    const { repository, artifacts, orchestrator } = setup({
      agent: new Error(
        `upstream rejected Bearer ${connectionSecret} for ${profileSecret}`,
      ),
    });
    const logs = captureRunSteps();

    let outcome;
    try {
      outcome = await Effect.runPromise(orchestrator.execute(claim));
    } finally {
      logs.restore();
    }

    expect(outcome.result).toMatchObject({
      outcome: "failed",
      failureCategory: "infrastructure",
    });
    expect(outcome.result.reason).toContain("[REDACTED]");
    expectNoSecrets(JSON.stringify(repository.results));
    expectNoSecrets(JSON.stringify(logs.steps()));
    for (const stored of artifacts.stored) {
      expectNoSecrets(new TextDecoder().decode(stored.artifact.content));
    }
    expect(artifacts.contentOf("workspace/server.go")).toContain("[REDACTED]");
    expect(outcome.result.observedEvidence?.artifactDiagnostics).toContainEqual(
      {
        path: "/workspace/logo.png",
        reason: "binary_not_sanitizable",
      },
    );
  });

  it("fails the attempt as infrastructure when artifact storage is unavailable", async () => {
    const { repository, execution, orchestrator } = setup({
      agent: leakyAgentResult(),
      failStore: new Error("r2 unavailable"),
    });

    const outcome = await Effect.runPromise(orchestrator.execute(claim));

    expect(outcome.result).toMatchObject({
      outcome: "failed",
      reason: "artifact_persistence_failed",
      failureCategory: "infrastructure",
      graderStatus: null,
    });
    expect(repository.results[0]?.graderStatus).toBeNull();
    expect(execution.destroyed).toBe(true);
    expectNoSecrets(JSON.stringify(repository.results));
  });
});
