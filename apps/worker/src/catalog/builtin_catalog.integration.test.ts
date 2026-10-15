import type { EvaluationConfigurationSnapshot } from "@api-agent-inspector/shared";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { EvaluationRunOrchestrator } from "../run/orchestrator.js";
import type { ClaimedEvaluationRun } from "../run/repository.js";
import { StaticEvaluationExecutionSpecificationResolver } from "../run/specification.js";
import { InMemoryEvaluationRunRepository } from "../testing/in_memory_evaluation_run_repository.js";
import { InMemoryExecutionEnvironment } from "../testing/in_memory_execution_environment.js";
import { RecordingArtifactStore } from "../testing/recording_artifact_store.js";
import { validConfigurationSnapshot } from "../testing/valid_configuration_snapshot.js";
import { createBuiltinWorkerCatalog } from "./index.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const evaluationId = "eval_123456789012345";
const runId = "run_123456789012345";

function snapshotWithFreshCredential(): EvaluationConfigurationSnapshot {
  const now = Date.now();
  return {
    ...validConfigurationSnapshot,
    credentialProvisioning:
      validConfigurationSnapshot.credentialProvisioning.map((entry) => ({
        ...entry,
        lifetime: {
          issuedAt: new Date(now - 60_000).toISOString(),
          expiresAt: new Date(now + 600_000).toISOString(),
        },
      })),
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
  it("resolves a control-plane snapshot, runs hello world, and cleans up", async () => {
    const catalog = createBuiltinWorkerCatalog();
    const claim = buildClaim();
    const repository = new InMemoryEvaluationRunRepository({
      claimOutcome: { kind: "claimed", claim },
    });
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = (command) =>
      command === "echo hello world"
        ? { exitCode: 0, stdout: "hello world\n", stderr: "", durationMs: 3 }
        : { exitCode: 0, stdout: "", stderr: "", durationMs: 0 };

    const orchestrator = new EvaluationRunOrchestrator({
      repository,
      execution,
      credentialInjector: execution,
      credentials: catalog.credentials,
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

    const result = await Effect.runPromise(orchestrator.execute(claim));

    expect(result.persisted).toBe(true);
    expect(result.cleanupFailures).toEqual([]);
    expect(result.result).toMatchObject({
      outcome: "completed",
      failureCategory: null,
      graderStatus: "pass",
    });
    expect(repository.phases).toEqual(["provisioning", "running", "grading"]);
    expect(execution.commands).toContain("echo hello world");
    expect(execution.reads).toContain("/workspace/TASK.md");
    expect(execution.destroyed).toBe(true);
    expect(execution.secrets.size).toBe(0);

    const observed = result.result.evidence[0]?.observed as {
      stdout?: string;
    };
    expect(observed.stdout).toContain("hello world");
  });

  it("registers the graders, harnesses, and task keys the control plane emits", () => {
    const catalog = createBuiltinWorkerCatalog();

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
