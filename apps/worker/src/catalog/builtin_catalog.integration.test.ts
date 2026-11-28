import type { CredentialInjectionPlan } from "@api-agent-inspector/agents";
import { CodexAgentHarness } from "@api-agent-inspector/agents";
import type { EvaluationConfigurationSnapshot } from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import type {
  CredentialSecretDestination,
  EvaluationCredentialProvider,
} from "../credential_provider.js";
import { EvaluationRunOrchestrator } from "../run/orchestrator.js";
import type { ClaimedEvaluationRun } from "../run/repository.js";
import { StaticEvaluationExecutionSpecificationResolver } from "../run/specification.js";
import { FakeApiConnectionResolver } from "../testing/fake_api_connection_resolver.js";
import { captureRunSteps } from "../testing/effect_log_capture.js";
import { InMemoryEvaluationRunRepository } from "../testing/in_memory_evaluation_run_repository.js";
import { InMemoryExecutionEnvironment } from "../testing/in_memory_execution_environment.js";
import { RecordingArtifactStore } from "../testing/recording_artifact_store.js";
import { validConfigurationSnapshot } from "../testing/valid_configuration_snapshot.js";
import { BuiltinHelloWorldHarness } from "./builtin_hello_world_harness.js";
import { builtinMockCredentialValue } from "./builtin_mock_credential_provider.js";
import { createBuiltinWorkerCatalog } from "./index.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const evaluationId = "eval_123456789012345";
const runId = "run_123456789012345";

const codexCommandPrefix =
  "cat '/workspace/TASK.md' | codex exec --sandbox danger-full-access";

const codexStdout = [
  '{"type":"thread.started"}',
  '{"type":"turn.completed","usage":{"input_tokens":11,"output_tokens":7}}',
].join("\n");

function snapshotWithFreshCredential(): EvaluationConfigurationSnapshot {
  const now = Date.now();
  const lifetime = {
    issuedAt: new Date(now - 60_000).toISOString(),
    expiresAt: new Date(now + 600_000).toISOString(),
  };
  return {
    ...validConfigurationSnapshot,
    credentialProvisioning: [
      ...validConfigurationSnapshot.credentialProvisioning.map((entry) => ({
        ...entry,
        lifetime,
      })),
      {
        authMethod: "bearer_token",
        source: "agent_profile",
        credentialRef: "credref-agent-profile",
        scope: {
          tenantId,
          evaluationId,
          runId,
        },
        lifetime,
        revocation: { revocable: false },
        audit: { auditId: "agent-profile-run_123456789012345" },
        injection: {
          kind: "outbound_header",
          host: "api.openai.com",
          header: "authorization",
          prefix: "Bearer ",
        },
      },
    ],
  };
}

function withAgentProfileCredential(
  credentials: EvaluationCredentialProvider,
): EvaluationCredentialProvider {
  return {
    provision: (plan: CredentialInjectionPlan, destination: CredentialSecretDestination) =>
      plan.source === "agent_profile"
        ? destination.injectSecret(builtinMockCredentialValue)
        : credentials.provision(plan, destination),
    revoke: (plan: CredentialInjectionPlan) => credentials.revoke(plan),
  };
}

function buildClaim(): ClaimedEvaluationRun {
  return {
    message: {
      evaluationId,
      tenantId,
      runId,
      runInternalId: 101,
      attempt: 1,
    },
    persistedRun: {
      runId,
      evaluationId,
      runInternalId: 101,
      runTenantId: tenantId,
      evaluationTenantId: tenantId,
      agentId: "codex",
      taskKey: "core.create-resource",
      status: "claimed",
      configurationSnapshot: snapshotWithFreshCredential(),
    },
    attemptId: 77,
    fencingToken: "1",
    leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
}

describe("builtin worker catalog (control-plane snapshot -> fake sandbox)", () => {
  it("runs the real codex harness through the sandbox and grades the result", async () => {
    const catalog = createBuiltinWorkerCatalog();
    const claim = buildClaim();
    const repository = new InMemoryEvaluationRunRepository({
      claimOutcome: { kind: "claimed", claim },
    });
    const execution = new InMemoryExecutionEnvironment();
    const artifacts = new RecordingArtifactStore();
    execution.execOutcome = (command) =>
      command.startsWith(codexCommandPrefix)
        ? { exitCode: 0, stdout: codexStdout, stderr: "", durationMs: 3 }
        : { exitCode: 0, stdout: "", stderr: "", durationMs: 0 };

    const orchestrator = new EvaluationRunOrchestrator({
      repository,
      execution,
      credentialInjector: execution,
      credentials: withAgentProfileCredential(catalog.credentials),
      apiConnections: new FakeApiConnectionResolver(),
      artifacts: artifacts,
      harnesses: catalog.harnesses,
      graders: catalog.graders,
      specificationResolver: new StaticEvaluationExecutionSpecificationResolver(
        {
          taskCatalog: catalog.taskCatalog,
          graderCatalog: catalog.graderCatalog,
          availableAgentIds: catalog.harnesses,
        },
      ),
    });

    const result = await Effect.runPromise(orchestrator.execute(claim));

    expect(result.persisted).toBe(true);
    expect(result.cleanupFailures).toEqual([]);
    expect(result.result).toMatchObject({
      outcome: "completed",
      failureCategory: null,
      graderStatus: "pass",
    });
    expect(repository.phases).toEqual(["provisioning", "running", "grading"]);
    expect(execution.commands).toEqual([
      expect.stringMatching(
        /^cat '\/workspace\/TASK\.md' \| codex exec --sandbox danger-full-access --json --ephemeral --ignore-user-config --skip-git-repo-check -$/,
      ),
    ]);
    expect(execution.execs[0]?.options).toMatchObject({
      cwd: "/workspace",
      timeoutMs: 300000,
      env: { CODEX_API_KEY: "sk-codex-egress-placeholder" },
    });
    expect(execution.destroyed).toBe(true);
    expect(execution.secrets.size).toBe(0);

    const observed = result.result.evidence[0]?.observed as {
      exitCode?: number;
    };
    expect(observed.exitCode).toBe(0);
    expect(artifacts.contentOf("logs/agent-stdout.log")).toContain(
      '"type":"turn.completed"',
    );
  });

  it("logs the harness exit code the sandbox returned", async () => {
    const catalog = createBuiltinWorkerCatalog();
    const claim = buildClaim();
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = () => ({
      exitCode: 0,
      stdout: codexStdout,
      stderr: "",
      durationMs: 42,
    });
    const orchestrator = new EvaluationRunOrchestrator({
      repository: new InMemoryEvaluationRunRepository({
        claimOutcome: { kind: "claimed", claim },
      }),
      execution,
      credentialInjector: execution,
      credentials: withAgentProfileCredential(catalog.credentials),
      apiConnections: new FakeApiConnectionResolver(),
      artifacts: new RecordingArtifactStore(),
      harnesses: catalog.harnesses,
      graders: catalog.graders,
      specificationResolver: new StaticEvaluationExecutionSpecificationResolver(
        {
          taskCatalog: catalog.taskCatalog,
          graderCatalog: catalog.graderCatalog,
          availableAgentIds: catalog.harnesses,
        },
      ),
    });

    const logs = captureRunSteps();
    try {
      await Effect.runPromise(orchestrator.execute(claim));
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toContainEqual(
      expect.objectContaining({
        message: "run.harness.finished",
        evaluationId,
        runId,
        attempt: 1,
        exitCode: 0,
        durationMs: 42,
      }),
    );
  });

  it("registers the graders, harnesses, and task keys the control plane emits", () => {
    const catalog = createBuiltinWorkerCatalog();

    expect(catalog.harnesses.get("codex")).toBeInstanceOf(CodexAgentHarness);
    expect(catalog.harnesses.get("claude-code")).toBeInstanceOf(
      BuiltinHelloWorldHarness,
    );
    expect(catalog.harnesses.get("opencode")).toBeInstanceOf(
      BuiltinHelloWorldHarness,
    );
    expect([...catalog.graderCatalog.keys()]).toEqual([
      "builtin.api-readiness",
    ]);
    expect([...catalog.graders.keys()]).toEqual(["builtin.api-readiness"]);
    expect([...catalog.harnesses.keys()]).toEqual([
      "codex",
      "claude-code",
      "opencode",
    ]);
    expect([...catalog.taskCatalog.keys()]).toEqual([
      "core.create-resource",
      "sdk.install-and-use",
      "errors.handle-failure",
      "webhooks.handle-event",
    ]);
  });
});
