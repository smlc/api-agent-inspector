import type { AgentHarness, AgentRunResult } from "@api-agent-inspector/agents";
import { mapEnvironmentManifestToAgentRun } from "@api-agent-inspector/agents";
import type {
  EnvironmentHandle,
  EnvironmentManifest,
  ExecutionEnvironment,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import type { Grader, GraderResult } from "@api-agent-inspector/graders";
import { mapResolvedInputsToGraderInput } from "@api-agent-inspector/graders";
import type {
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationCredentialProvisioning,
  EvaluationObservedEvidence,
  EvaluationRunAttemptResult,
  EvaluationRunFailureCategory,
  EvaluationTargetConfiguration,
  EvaluationTaskDefinition,
  ArtifactReference,
} from "@api-agent-inspector/shared";
import type { ArtifactStore } from "./artifact_store.js";
import type { EvaluationCredentialProvider } from "./credential_provider.js";
import { provisionAgentRunCredentials } from "./credential_provider.js";
import type {
  ClaimedEvaluationRun,
  EvaluationRunRepository,
} from "./evaluation_run_repository.js";

const workspaceDirectory = "/workspace";
const instructionsFileName = "TASK.md";
const destroyOn = [
  "success",
  "failure",
  "timeout",
  "cancellation",
  "retry",
] as const;

export interface EvaluationRunOrchestratorDeps {
  repository: EvaluationRunRepository;
  execution: ExecutionEnvironment;
  credentialInjector: SecureCredentialInjector;
  credentials: EvaluationCredentialProvider;
  artifacts: ArtifactStore;
  harnesses: ReadonlyMap<EvaluationAgentId, AgentHarness>;
  graders: ReadonlyMap<string, Grader>;
  taskDefinitions: ReadonlyMap<string, EvaluationTaskDefinition>;
}

interface PipelineErrorSummary {
  category: EvaluationRunFailureCategory;
  reason: string;
}

export interface EvaluationRunExecution {
  persisted: boolean;
  result: EvaluationRunAttemptResult;
  cleanupFailures: ReadonlyArray<string>;
}

export class EvaluationRunOrchestrator {
  constructor(private readonly deps: EvaluationRunOrchestratorDeps) {}

  async execute(claim: ClaimedEvaluationRun): Promise<EvaluationRunExecution> {
    const { persistedRun } = claim;
    const snapshot = persistedRun.configurationSnapshot;

    const taskDefinition = this.deps.taskDefinitions.get(persistedRun.taskKey);
    if (!taskDefinition) {
      return this.persist(
        claim,
        failureResult("infrastructure", "task_definition_unavailable"),
      );
    }

    const target = this.buildTargetConfiguration(snapshot, persistedRun.taskKey);
    const harness = this.deps.harnesses.get(persistedRun.agentId);
    const grader = this.deps.graders.get(target.grader.id);
    if (!harness || !grader) {
      return this.persist(
        claim,
        failureResult(
          "infrastructure",
          harness ? "grader_unavailable" : "agent_harness_unavailable",
        ),
      );
    }

    const manifest = buildEnvironmentManifest(
      target,
      taskDefinition,
      persistedRun.agentId,
      snapshot,
    );

    await this.deps.repository.transitionRunPhase(claim, "provisioning");

    let environment: EnvironmentHandle | undefined;
    let credentialSession: { cleanup(): Promise<void> } | undefined;
    let agentResult: AgentRunResult | undefined;
    let observedEvidence: EvaluationObservedEvidence | undefined;
    let graderResult: GraderResult | undefined;
    let result: EvaluationRunAttemptResult;

    try {
      environment = await this.deps.execution.create({
        evaluationId: persistedRun.evaluationId,
        runId: persistedRun.runId,
        attempt: claim.message.attempt,
        allowInternet: target.execution.networkPolicy.allowInternet,
      });

      await this.deps.execution.writeFile(
        environment,
        `${workspaceDirectory}/${instructionsFileName}`,
        manifest.task.scenario,
      );

      const preparedRun = mapEnvironmentManifestToAgentRun({
        manifest,
        environment,
        execution: this.deps.execution,
        credentialProvisioning: findRunCredentialProvisioning(
          snapshot,
          persistedRun.runId,
        ),
        credentialScope: {
          tenantId: persistedRun.runTenantId,
          evaluationId: persistedRun.evaluationId,
          runId: persistedRun.runId,
        },
      });

      credentialSession = await provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope: {
          tenantId: persistedRun.runTenantId,
          evaluationId: persistedRun.evaluationId,
          runId: persistedRun.runId,
        },
        provider: this.deps.credentials,
        injector: this.deps.credentialInjector,
      });

      await this.deps.repository.transitionRunPhase(claim, "running");
      agentResult = await harness.run(preparedRun.input);

      await this.deps.repository.transitionRunPhase(claim, "grading");
      observedEvidence = await this.collectObservedEvidence(
        claim,
        environment,
        manifest,
        target,
        agentResult,
      );

      graderResult = await grader.run(
        mapResolvedInputsToGraderInput({
          evaluationId: persistedRun.evaluationId,
          runId: persistedRun.runId,
          configuration: target,
          taskDefinition,
          observedEvidence,
          agentResult,
          environment,
          execution: this.deps.execution,
        }),
      );

      result = buildGradedResult(graderResult, observedEvidence);
    } catch (error) {
      result = buildErrorResult(error, observedEvidence);
    }

    const cleanupFailures = await this.cleanup(credentialSession, environment);
    return this.persist(claim, result, cleanupFailures);
  }

  private async collectObservedEvidence(
    claim: ClaimedEvaluationRun,
    environment: EnvironmentHandle,
    manifest: EnvironmentManifest,
    target: EvaluationTargetConfiguration,
    agentResult: AgentRunResult,
  ): Promise<EvaluationObservedEvidence> {
    let artifacts: ArtifactReference[];
    try {
      const collected = await this.deps.execution.collectArtifacts(
        environment,
        manifest.cleanup.artifactPaths,
      );
      artifacts = await Promise.all(
        collected.map((artifact) =>
          this.deps.artifacts.store(
            {
              tenantId: claim.persistedRun.runTenantId,
              evaluationId: claim.persistedRun.evaluationId,
              runId: claim.persistedRun.runId,
              attempt: claim.message.attempt,
            },
            artifact,
          ),
        ),
      );
    } catch {
      artifacts = [];
    }

    return {
      repository: { snapshotDigest: target.task.definition.immutableRef },
      runtime: {
        name: target.execution.runtime.displayValue,
        version: target.execution.runtime.immutableRef,
      },
      dependencies: [],
      commands: manifest.task.testCommands.map((command) => ({
        command,
        exitCode: agentResult.exitCode ?? 1,
        durationMs: agentResult.durationMs,
      })),
      sdkUsage: [
        { packageName: target.sdk.packageName, version: target.sdk.version.displayValue },
      ],
      apiInteractions: [],
      artifacts,
    };
  }

  private async cleanup(
    credentialSession: { cleanup(): Promise<void> } | undefined,
    environment: EnvironmentHandle | undefined,
  ): Promise<string[]> {
    const resources: string[] = [];

    if (credentialSession) {
      try {
        await credentialSession.cleanup();
      } catch {
        resources.push("credentials");
      }
    }

    if (environment) {
      try {
        await this.deps.execution.destroy(environment);
      } catch {
        resources.push("environment");
      }
    }

    return resources;
  }

  private async persist(
    claim: ClaimedEvaluationRun,
    result: EvaluationRunAttemptResult,
    cleanupFailures: ReadonlyArray<string> = [],
  ): Promise<EvaluationRunExecution> {
    const persisted = await this.deps.repository.completeAttempt(claim, result);
    return { persisted, result, cleanupFailures };
  }

  private buildTargetConfiguration(
    snapshot: EvaluationConfigurationSnapshot,
    taskKey: string,
  ): EvaluationTargetConfiguration {
    const task = snapshot.tasks.find((entry) => entry.key === taskKey);
    if (!task) {
      throw new Error("Evaluation run task is missing from the configuration snapshot");
    }

    return {
      api: snapshot.shared.api,
      documentation: snapshot.shared.documentation,
      sdk: snapshot.shared.sdk,
      task: { key: task.key, definition: task.definition },
      grader: task.grader,
      execution: snapshot.shared.execution,
    };
  }
}

function buildEnvironmentManifest(
  target: EvaluationTargetConfiguration,
  taskDefinition: EvaluationTaskDefinition,
  agentId: EvaluationAgentId,
  snapshot: EvaluationConfigurationSnapshot,
): EnvironmentManifest {
  const scenario = renderInstructions(
    taskDefinition.instructionsTemplate,
    snapshot.scenario,
  );

  return {
    target,
    agentId,
    repository: { kind: "empty", workingDirectory: workspaceDirectory },
    task: {
      scenario,
      instructionsPath: `${workspaceDirectory}/${instructionsFileName}`,
      setupCommands: [...taskDefinition.setupCommands],
      testCommands: [...taskDefinition.testCommands],
    },
    nonSecretEnvironmentVariableNames: [],
    cleanup: {
      destroyOn: [...destroyOn],
      artifactPaths: taskDefinition.fixturePaths.map(
        (path) => `${workspaceDirectory}/${path}`,
      ),
    },
  };
}

function renderInstructions(template: string, scenario: string | null): string {
  return template.replaceAll("{{scenario}}", scenario ?? "");
}

function findRunCredentialProvisioning(
  snapshot: EvaluationConfigurationSnapshot,
  runId: string,
): EvaluationCredentialProvisioning | undefined {
  return snapshot.credentialProvisioning.find(
    (entry) => entry.scope.runId === runId,
  );
}

function buildGradedResult(
  graderResult: GraderResult,
  observedEvidence: EvaluationObservedEvidence,
): EvaluationRunAttemptResult {
  return {
    outcome: graderResult.status === "pass" ? "completed" : "failed",
    reason: null,
    failureCategory: graderResult.failureCategory,
    graderId: graderResult.graderId,
    graderStatus: graderResult.status,
    graderExplanation: graderResult.explanation,
    durationMs: graderResult.durationMs,
    evidence: graderResult.evidence.map((entry) => ({
      kind: entry.kind,
      expected: entry.expected ?? null,
      observed: entry.observed ?? null,
      artifacts: [...entry.artifacts],
    })),
    observedEvidence,
  };
}

function failureResult(
  category: EvaluationRunFailureCategory,
  reason: string,
): EvaluationRunAttemptResult {
  return {
    outcome: "failed",
    reason,
    failureCategory: category,
    graderId: null,
    graderStatus: null,
    graderExplanation: null,
    durationMs: null,
    evidence: [],
    observedEvidence: null,
  };
}

function buildErrorResult(
  error: unknown,
  observedEvidence: EvaluationObservedEvidence | undefined,
): EvaluationRunAttemptResult {
  const summary = summarizeError(error);
  return {
    ...failureResult(summary.category, summary.reason),
    observedEvidence: observedEvidence ?? null,
  };
}

function summarizeError(error: unknown): PipelineErrorSummary {
  const name = error instanceof Error ? error.name : "";
  const categoryValue = (error as { category?: unknown }).category;
  const failureCategoryValue = (error as { failureCategory?: unknown }).failureCategory;

  if (name === "CredentialProvisioningError") {
    return {
      category: "environment",
      reason: typeof categoryValue === "string" ? categoryValue : "credential_provisioning_failed",
    };
  }

  if (name === "AgentRunMappingError") {
    return {
      category: "infrastructure",
      reason: typeof categoryValue === "string" ? categoryValue : "agent_run_mapping_failed",
    };
  }

  if (name === "GraderInputMappingError") {
    return {
      category: "grader",
      reason:
        typeof failureCategoryValue === "string"
          ? `grader_${failureCategoryValue}`
          : "grader_mapping_failed",
    };
  }

  return { category: "infrastructure", reason: "execution_failed" };
}
