import type { AgentHarness, AgentRunResult } from "@api-agent-inspector/agents";
import {
  AgentRunMappingError,
  mapEnvironmentManifestToAgentRun,
  reconcileProviderCredentials,
} from "@api-agent-inspector/agents";
import type {
  Artifact,
  EgressRecordsDrain,
  EnvironmentHandle,
  EnvironmentManifest,
  ExecutionEnvironment,
  OutboundCredentialTarget,
  SandboxResourceRequest,
  SecureCredentialInjector,
} from "@api-agent-inspector/execution";
import {
  SandboxResourceLimitsError,
  assertSandboxResourceRequest,
} from "@api-agent-inspector/execution";
import type { Grader, GraderResult } from "@api-agent-inspector/graders";
import {
  GraderInputMappingError,
  mapResolvedInputsToGraderInput,
} from "@api-agent-inspector/graders";
import type {
  ArtifactDiagnostic,
  ArtifactReference,
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationCredentialProvisioning,
  EvaluationObservedEvidence,
  EvaluationRunAttemptResult,
  EvaluationRunFailureCategory,
  EvaluationTargetConfiguration,
  ObservedApiInteraction,
  ObservedCommand,
} from "@api-agent-inspector/shared";
import { parseApiConnectionSandboxUrl } from "@api-agent-inspector/shared";
import { Data, Effect, Exit, Schema } from "effect";
import type { ArtifactScope, ArtifactStore } from "../artifact_store.js";
import type { EvaluationCredentialProvider } from "../credential_provider.js";
import {
  CredentialProvisioningError,
  provisionAgentRunCredentials,
} from "../credential_provider.js";
import {
  ApiConnectionResolutionError,
  type ApiConnectionResolver,
  type ResolvedApiConnection,
} from "../api_connection/api_connection_resolver.js";
import { ApiConnectionCredentialProvider } from "../api_connection/api_connection_credential_provider.js";
import {
  EnvironmentMaterializationError,
  materializeEnvironment,
  type MaterializedSetupCommand,
} from "../environment_materializer.js";
import { AttemptRedactor, freeText } from "./attempt_redactor.js";
import {
  collectWorkspaceArtifacts,
  leaseFencedArtifactStore,
  storeArtifacts,
  type FencedArtifactStore,
  type WorkspaceArtifacts,
} from "./artifact_collection.js";
import {
  failureEvidenceBudgetMs,
  leaseRenewalIntervalMs,
  maxAttemptBudgetMs,
  runLeaseDurationSeconds,
} from "./execution_budget.js";
import { splitEgressRecords } from "./egress_recorder.js";
import { renewLeaseUntilLost } from "./lease_renewal.js";
import { runLogFields } from "./log_fields.js";
import {
  EvaluationSpecificationError,
  type EvaluationExecutionSpecification,
  type EvaluationExecutionSpecificationResolver,
} from "./specification.js";
import type {
  ClaimedEvaluationRun,
  EvaluationRunRepository,
  PersistedEvaluationRun,
} from "./repository.js";

export interface EvaluationRunOrchestratorDeps {
  repository: EvaluationRunRepository;
  execution: ExecutionEnvironment;
  credentialInjector: SecureCredentialInjector;
  credentials: EvaluationCredentialProvider;
  apiConnections: Pick<ApiConnectionResolver, "resolve">;
  artifacts: ArtifactStore;
  harnesses: ReadonlyMap<EvaluationAgentId, AgentHarness>;
  graders: ReadonlyMap<string, Grader>;
  specificationResolver: EvaluationExecutionSpecificationResolver;
  leaseDurationSeconds?: number;
}

export class EvaluationRunOrchestrationError extends Schema.TaggedError<EvaluationRunOrchestrationError>()(
  "EvaluationRunOrchestrationError",
  { cause: Schema.Defect() },
) {}

export interface EvaluationRunExecution {
  persisted: boolean;
  result: EvaluationRunAttemptResult;
  cleanupFailures: ReadonlyArray<string>;
}

type CleanupResource = "credentials" | "environment";

class RunStageFailure extends Data.TaggedError("RunStageFailure")<{
  readonly outcome: "failed" | "timed_out";
  readonly failureCategory: EvaluationRunFailureCategory;
  readonly reason: string;
  readonly detail: string | null;
  readonly observedEvidence: EvaluationObservedEvidence | null;
}> {}

interface AttemptState {
  leaseLost: boolean;
  observedEvidence: EvaluationObservedEvidence | null;
  egressRecords: EgressRecordsDrain | null;
  egressUnavailable: boolean;
  setupCommands: ObservedCommand[];
}

type AttemptDeps = Omit<EvaluationRunOrchestratorDeps, "artifacts"> & {
  artifacts: FencedArtifactStore;
};

interface AttemptSpecification {
  target: EvaluationTargetConfiguration;
  taskDefinition: EvaluationExecutionSpecification["taskDefinition"];
  manifest: EnvironmentManifest;
}

export class EvaluationRunOrchestrator {
  constructor(private readonly deps: EvaluationRunOrchestratorDeps) {}

  execute(
    claim: ClaimedEvaluationRun,
  ): Effect.Effect<EvaluationRunExecution, EvaluationRunOrchestrationError> {
    return executeClaim(this.deps, claim);
  }
}

const executeClaim = Effect.fn("EvaluationRunOrchestrator.execute")(function* (
  deps: EvaluationRunOrchestratorDeps,
  claim: ClaimedEvaluationRun,
): Effect.fn.Return<EvaluationRunExecution, EvaluationRunOrchestrationError> {
  const { persistedRun } = claim;
  const redactor = new AttemptRedactor();
  const attemptState: AttemptState = {
    leaseLost: false,
    observedEvidence: null,
    egressRecords: null,
    egressUnavailable: false,
    setupCommands: [],
  };

  const resolution = yield* resolveSpecification(deps, persistedRun);
  if (resolution.kind === "rejected") {
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult("configuration", `specification_${resolution.category}`),
    );
  }

  const { target, taskDefinition, manifest } = resolution.specification;
  const harness = deps.harnesses.get(persistedRun.agentId);
  if (harness === undefined) {
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult("configuration", "specification_unknown_harness"),
    );
  }
  const grader = deps.graders.get(target.grader.id);
  if (grader === undefined) {
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult("configuration", "specification_unknown_grader"),
    );
  }

  const providerCredentials = reconcileProviderCredentials(
    persistedRun.agentId,
    findRunCredentialProvisionings(
      persistedRun.configurationSnapshot,
      persistedRun.runId,
    ),
  );
  if (!providerCredentials.ok) {
    yield* Effect.logWarning("run.provider_credential.rejected", {
      ...runLogFields(claim.message),
      reason: providerCredentials.reason,
    });
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult("configuration", providerCredentials.reason),
    );
  }

  if (target.execution.timeoutMs > maxAttemptBudgetMs) {
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult(
        "configuration",
        "specification_timeout_exceeds_attempt_budget",
      ),
    );
  }

  if (
    !resourceLimitsSupported(deps.execution, target.execution.resourceLimits)
  ) {
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult(
        "configuration",
        "specification_resource_limits_unsupported",
      ),
    );
  }

  const apiConnection = yield* resolveApiConnection(deps, persistedRun);
  if (apiConnection.kind === "rejected") {
    yield* Effect.logWarning("run.connection.rejected", {
      ...runLogFields(claim.message),
      reason: apiConnection.reason,
      failureMode: apiConnection.failureMode,
      causeName: apiConnection.causeName,
    });
    return yield* persistAttempt(
      deps,
      claim,
      redactor,
      failureResult(apiConnection.category, apiConnection.reason),
    );
  }

  for (const header of apiConnection.connection.headers) {
    redactor.register(header.value);
  }

  yield* Effect.tryPromise({
    try: () => deps.repository.transitionRunPhase(claim, "provisioning"),
    catch: (cause) => new EvaluationRunOrchestrationError({ cause }),
  });

  const leaseDurationSeconds =
    deps.leaseDurationSeconds ?? runLeaseDurationSeconds;
  const cleanupFailures: string[] = [];
  const attemptDeps: AttemptDeps = {
    ...deps,
    artifacts: leaseFencedArtifactStore(
      deps.artifacts,
      () => !attemptState.leaseLost,
    ),
  };
  const attempt = yield* Effect.onInterrupt(
    Effect.scoped(
      runAttempt(
        attemptDeps,
        claim,
        { target, taskDefinition, manifest },
        harness,
        grader,
        apiConnection.connection,
        cleanupFailures,
        redactor,
        attemptState,
      ).pipe(
        Effect.timeoutOrElse({
          duration: target.execution.timeoutMs,
          orElse: () =>
            Effect.fail(
              new RunStageFailure({
                outcome: "timed_out",
                failureCategory: "infrastructure",
                reason: "attempt_timed_out",
                detail: null,
                observedEvidence: null,
              }),
            ),
        }),
        Effect.raceFirst(
          renewLeaseUntilLost(
            () => deps.repository.renewLease(claim, leaseDurationSeconds),
            leaseRenewalIntervalMs(leaseDurationSeconds),
            runLogFields(claim.message),
          ).pipe(
            Effect.tapError(() =>
              Effect.sync(() => {
                attemptState.leaseLost = true;
              }),
            ),
          ),
        ),
        Effect.map((result) => ({ leaseHeld: true, result })),
        Effect.catchTag("EvaluationRunLeaseLost", () =>
          Effect.logWarning("run.lease.lost", runLogFields(claim.message)).pipe(
            Effect.map(() => ({
              leaseHeld: false,
              result: failureResult("infrastructure", "lease_lost"),
            })),
          ),
        ),
        Effect.catch((failure) =>
          Effect.logWarning("run.attempt.failed", {
            ...runLogFields(claim.message),
            failureCategory: failure.failureCategory,
            reason: redactor.text(freeText(failure.reason)),
            detail:
              failure.detail === null
                ? null
                : redactor.text(freeText(failure.detail)),
          }).pipe(
            Effect.map(() => ({
              leaseHeld: true,
              result: buildErrorResult(failure, attemptState.observedEvidence),
            })),
          ),
        ),
      ),
    ),
    () => persistCancelledAttempt(deps, claim),
  );

  if (cleanupFailures.length > 0) {
    yield* Effect.logError("run.cleanup.failed", {
      ...runLogFields(claim.message),
      resources: cleanupFailures,
    });
  } else {
    yield* Effect.logInfo("run.cleanup.finished", runLogFields(claim.message));
  }

  if (!attempt.leaseHeld) {
    return {
      persisted: false,
      result: redactor.result(attempt.result),
      cleanupFailures,
    } satisfies EvaluationRunExecution;
  }

  return yield* persistAttempt(
    deps,
    claim,
    redactor,
    attempt.result,
    cleanupFailures,
  );
});

const persistCancelledAttempt = (
  deps: EvaluationRunOrchestratorDeps,
  claim: ClaimedEvaluationRun,
) =>
  Effect.tryPromise({
    try: () =>
      deps.repository.completeAttempt(claim, {
        ...failureResult("infrastructure", "attempt_cancelled"),
        outcome: "cancelled",
      }),
    catch: (cause) => cause,
  }).pipe(Effect.ignore);

const resolveApiConnection = (
  deps: EvaluationRunOrchestratorDeps,
  persistedRun: PersistedEvaluationRun,
) =>
  Effect.promise(async () => {
    try {
      const connection = await deps.apiConnections.resolve(
        persistedRun.runTenantId,
        persistedRun.configurationSnapshot.apiConnection,
      );
      assertInjectionHostsMatchConnection(connection, persistedRun);
      return { kind: "resolved" as const, connection };
    } catch (cause) {
      return cause instanceof ApiConnectionResolutionError
        ? {
            kind: "rejected" as const,
            reason: cause.reason,
            category: cause.failureCategory,
            failureMode: cause.failureMode,
            causeName: errorName(cause.cause),
          }
        : {
            kind: "rejected" as const,
            reason: "connection_unreadable",
            category: "infrastructure" as const,
            failureMode: null,
            causeName: errorName(cause),
          };
    }
  });

function errorName(cause: unknown): string | null {
  if (
    typeof cause === "object" &&
    cause !== null &&
    "name" in cause &&
    typeof cause.name === "string"
  ) {
    return cause.name;
  }
  return null;
}

const resolveSpecification = Effect.fnUntraced(function* (
  deps: EvaluationRunOrchestratorDeps,
  persistedRun: PersistedEvaluationRun,
) {
  return yield* Effect.try({
    try: () => deps.specificationResolver.resolve(persistedRun),
    catch: (cause) => cause,
  }).pipe(
    Effect.map((specification) => ({
      kind: "resolved" as const,
      specification,
    })),
    Effect.catch((cause) =>
      cause instanceof EvaluationSpecificationError
        ? Effect.succeed({
            kind: "rejected" as const,
            category: cause.category,
          })
        : Effect.fail(new EvaluationRunOrchestrationError({ cause })),
    ),
  );
});

const runAttempt = Effect.fnUntraced(function* (
  deps: AttemptDeps,
  claim: ClaimedEvaluationRun,
  specification: AttemptSpecification,
  harness: AgentHarness,
  grader: Grader,
  apiConnection: ResolvedApiConnection,
  cleanupFailures: string[],
  redactor: AttemptRedactor,
  attemptState: AttemptState,
) {
  const { persistedRun } = claim;
  const { target, taskDefinition, manifest } = specification;
  const scope = {
    tenantId: persistedRun.runTenantId,
    evaluationId: persistedRun.evaluationId,
    runId: persistedRun.runId,
  };
  const credentialProvisionings = findRunCredentialProvisionings(
    persistedRun.configurationSnapshot,
    persistedRun.runId,
  );
  const credentials = new ApiConnectionCredentialProvider(
    apiConnection,
    deps.credentials,
  );

  const environment = yield* Effect.acquireRelease(
    stage(() =>
      deps.execution.create({
        evaluationId: persistedRun.evaluationId,
        runId: persistedRun.runId,
        attempt: claim.message.attempt,
        allowInternet: target.execution.networkPolicy.allowInternet,
        allowedHosts: target.execution.networkPolicy.allowedHosts,
        resourceLimits: target.execution.resourceLimits,
        outboundCredentials: outboundCredentialTargets(credentialProvisionings),
        recordedTargetHosts: credentialProvisionings
          .filter((entry) => entry.source === "api_connection")
          .map((entry) => entry.injection.host.toLowerCase()),
      }),
    ),
    (environment) =>
      release(
        "environment",
        () => deps.execution.destroy(environment),
        cleanupFailures,
      ),
  );

  yield* Effect.logInfo("run.sandbox.created", runLogFields(claim.message));

  return yield* runProvisionedAttempt(
    deps,
    claim,
    { target, taskDefinition, manifest },
    environment,
    harness,
    grader,
    credentials,
    credentialProvisionings,
    scope,
    cleanupFailures,
    redactor,
    attemptState,
  ).pipe(
    Effect.onExit((exit) =>
      Exit.isFailure(exit) &&
      attemptState.observedEvidence === null &&
      !attemptState.leaseLost
        ? collectFailureEvidence(
            deps,
            claim,
            environment,
            manifest,
            redactor,
            attemptState,
          )
        : Effect.void,
    ),
  );
});

const runProvisionedAttempt = Effect.fnUntraced(function* (
  deps: AttemptDeps,
  claim: ClaimedEvaluationRun,
  specification: AttemptSpecification,
  environment: EnvironmentHandle,
  harness: AgentHarness,
  grader: Grader,
  credentials: EvaluationCredentialProvider,
  credentialProvisionings: EvaluationCredentialProvisioning[],
  scope: { tenantId: string; evaluationId: string; runId: string },
  cleanupFailures: string[],
  redactor: AttemptRedactor,
  attemptState: AttemptState,
) {
  const { persistedRun } = claim;
  const { target, taskDefinition, manifest } = specification;

  yield* stage(async () => {
    try {
      const materialization = await materializeEnvironment({
        execution: deps.execution,
        environment,
        manifest,
        redactText: (text) => redactor.text(freeText(text)),
      });
      attemptState.setupCommands = toObservedCommands(
        materialization.setupCommands,
      );
      return materialization;
    } catch (cause) {
      const records = (
        cause as { setupCommands?: readonly MaterializedSetupCommand[] }
      ).setupCommands;
      if (records !== undefined) {
        attemptState.setupCommands = toObservedCommands(records);
      }
      throw cause;
    }
  });

  const preparedRun = yield* stage(() =>
    mapEnvironmentManifestToAgentRun({
      manifest,
      environment,
      execution: deps.execution,
      credentialProvisionings,
      credentialScope: scope,
    }),
  );

  yield* Effect.acquireRelease(
    stage(() =>
      provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope: scope,
        provider: credentials,
        injector: deps.credentialInjector,
        onSecretInjected: (secretValue) => redactor.register(secretValue),
      }),
    ),
    (session) =>
      release("credentials", () => session.cleanup(), cleanupFailures),
  );

  yield* stage(() => deps.repository.transitionRunPhase(claim, "running"));
  yield* Effect.logInfo("run.harness.started", runLogFields(claim.message));
  const agentResult = yield* stage(() => harness.run(preparedRun.input));
  yield* Effect.logInfo("run.harness.finished", {
    ...runLogFields(claim.message),
    exitCode: agentResult.exitCode,
    durationMs: agentResult.durationMs,
  });

  yield* stage(() => deps.repository.transitionRunPhase(claim, "grading"));
  const observedEvidence = yield* collectObservedEvidence(
    deps,
    claim,
    environment,
    manifest,
    agentResult,
    redactor,
    attemptState,
  );
  attemptState.observedEvidence = observedEvidence;

  const graderResult = yield* stage(
    () =>
      grader.run(
        mapResolvedInputsToGraderInput({
          evaluationId: persistedRun.evaluationId,
          runId: persistedRun.runId,
          configuration: target,
          taskDefinition,
          observedEvidence,
          agentResult,
          environment,
          execution: deps.execution,
        }),
      ),
    observedEvidence,
  );
  yield* Effect.logInfo("run.grading.finished", {
    ...runLogFields(claim.message),
    status: graderResult.status,
    failureCategory: graderResult.failureCategory,
    durationMs: graderResult.durationMs,
  });

  return buildGradedResult(graderResult, observedEvidence);
});

const readEgressRecordsOrNull = (
  execution: ExecutionEnvironment,
  environment: EnvironmentHandle,
) =>
  Effect.tryPromise({
    try: () => execution.readEgressRecords(environment),
    catch: (cause) => cause,
  }).pipe(Effect.catch(() => Effect.succeed(null)));

const emptyEgressDrain: EgressRecordsDrain = {
  records: [],
  droppedTargetApi: 0,
  droppedExternal: 0,
};

const drainEgressRecords = Effect.fnUntraced(function* (
  deps: AttemptDeps,
  claim: ClaimedEvaluationRun,
  environment: EnvironmentHandle,
  attemptState: AttemptState,
) {
  if (attemptState.egressRecords !== null) {
    return attemptState.egressRecords;
  }
  const records = yield* readEgressRecordsOrNull(deps.execution, environment);
  if (records === null) {
    yield* Effect.logWarning("run.egress.diagnostics", {
      ...runLogFields(claim.message),
      reason: "recorder_unavailable",
    });
    attemptState.egressUnavailable = true;
    attemptState.egressRecords = emptyEgressDrain;
    return emptyEgressDrain;
  }
  if (records.droppedTargetApi > 0 || records.droppedExternal > 0) {
    yield* Effect.logWarning("run.egress.diagnostics", {
      ...runLogFields(claim.message),
      reason: "records_capped",
      droppedTargetApi: records.droppedTargetApi,
      droppedExternal: records.droppedExternal,
    });
  }
  attemptState.egressRecords = records;
  return records;
});

const collectObservedEvidence = Effect.fnUntraced(function* (
  deps: AttemptDeps,
  claim: ClaimedEvaluationRun,
  environment: EnvironmentHandle,
  manifest: EnvironmentManifest,
  agentResult: AgentRunResult,
  redactor: AttemptRedactor,
  attemptState: AttemptState,
) {
  const drain = yield* drainEgressRecords(
    deps,
    claim,
    environment,
    attemptState,
  );
  const { apiInteractions, external } = splitEgressRecords(drain.records);

  const collected = yield* Effect.tryPromise({
    try: async () => {
      const workspace = workspaceArtifacts(
        deps,
        claim,
        environment,
        manifest,
        redactor,
      );
      const logs = await storeArtifacts(workspace, [
        ...agentLogArtifacts(agentResult),
        ...egressLogArtifacts(external, drain),
      ]);
      const files = await collectWorkspaceArtifacts(workspace);
      return {
        references: [...logs.references, ...files.references],
        diagnostics: [...logs.diagnostics, ...files.diagnostics],
      };
    },
    catch: () =>
      new RunStageFailure({
        outcome: "failed",
        failureCategory: "infrastructure",
        reason: "artifact_persistence_failed",
        detail: null,
        observedEvidence: null,
      }),
  });

  return buildObservedEvidence({
    commands: attemptState.setupCommands,
    apiInteractions,
    artifacts: collected.references,
    artifactDiagnostics: [
      ...collected.diagnostics,
      ...egressDiagnostics(drain, attemptState.egressUnavailable),
    ],
  });
});

const collectFailureEvidence = Effect.fnUntraced(function* (
  deps: AttemptDeps,
  claim: ClaimedEvaluationRun,
  environment: EnvironmentHandle,
  manifest: EnvironmentManifest,
  redactor: AttemptRedactor,
  attemptState: AttemptState,
) {
  const drain = yield* drainEgressRecords(
    deps,
    claim,
    environment,
    attemptState,
  );
  const collected = yield* Effect.tryPromise({
    try: () =>
      collectWorkspaceArtifacts(
        workspaceArtifacts(deps, claim, environment, manifest, redactor),
      ),
    catch: (cause) => cause,
  }).pipe(
    Effect.timeout(failureEvidenceBudgetMs),
    Effect.catch((cause) =>
      Effect.logWarning("run.evidence.failure_collection_failed", {
        ...runLogFields(claim.message),
        causeName: errorName(cause),
      }).pipe(Effect.map(() => null)),
    ),
  );

  if (collected === null) {
    attemptState.observedEvidence = buildObservedEvidence({
      commands: attemptState.setupCommands,
      apiInteractions: splitEgressRecords(drain.records).apiInteractions,
      artifacts: [],
      artifactDiagnostics: [
        { path: "artifacts", reason: "collection_failed" },
        ...egressDiagnostics(drain, attemptState.egressUnavailable),
      ],
    });
    return;
  }

  attemptState.observedEvidence = buildObservedEvidence({
    commands: attemptState.setupCommands,
    apiInteractions: splitEgressRecords(drain.records).apiInteractions,
    artifacts: collected.references,
    artifactDiagnostics: [
      ...collected.diagnostics,
      ...egressDiagnostics(drain, attemptState.egressUnavailable),
    ],
  });
});

const persistAttempt = Effect.fnUntraced(function* (
  deps: EvaluationRunOrchestratorDeps,
  claim: ClaimedEvaluationRun,
  redactor: AttemptRedactor,
  result: EvaluationRunAttemptResult,
  cleanupFailures: ReadonlyArray<string> = [],
) {
  const redacted = redactor.result(result);
  const persisted = yield* Effect.tryPromise({
    try: () => deps.repository.completeAttempt(claim, redacted),
    catch: (cause) => new EvaluationRunOrchestrationError({ cause }),
  });
  return { persisted, result: redacted, cleanupFailures };
});

const stage = <A>(
  attempt: () => A | Promise<A>,
  observedEvidence: EvaluationObservedEvidence | null = null,
): Effect.Effect<A, RunStageFailure> =>
  Effect.tryPromise({
    try: async () => attempt(),
    catch: (cause) => toStageFailure(cause, observedEvidence),
  });

const release = (
  resource: CleanupResource,
  cleanup: () => Promise<void>,
  cleanupFailures: string[],
): Effect.Effect<void> =>
  Effect.tryPromise({ try: cleanup, catch: () => resource }).pipe(
    Effect.catch((failed) =>
      Effect.sync(() => {
        cleanupFailures.push(failed);
      }),
    ),
  );

function outboundCredentialTargets(
  provisionings: readonly EvaluationCredentialProvisioning[],
): OutboundCredentialTarget[] {
  return provisionings.map(({ injection: { host, header, prefix } }) => ({
    host,
    header,
    ...(prefix === undefined ? {} : { prefix }),
  }));
}

function resourceLimitsSupported(
  execution: ExecutionEnvironment,
  limits: SandboxResourceRequest,
): boolean {
  try {
    assertSandboxResourceRequest(limits);
    execution.assertResourceLimitsSupported(limits);
    return true;
  } catch (cause) {
    if (cause instanceof SandboxResourceLimitsError) {
      return false;
    }
    throw cause;
  }
}

function findRunCredentialProvisionings(
  snapshot: EvaluationConfigurationSnapshot,
  runId: string,
): EvaluationCredentialProvisioning[] {
  return snapshot.credentialProvisioning.filter(
    (entry) => entry.scope.runId === runId,
  );
}

function assertInjectionHostsMatchConnection(
  connection: ResolvedApiConnection,
  persistedRun: PersistedEvaluationRun,
) {
  const sandbox = parseApiConnectionSandboxUrl(connection.sandboxUrl);
  if (!sandbox.ok) {
    throw new ApiConnectionResolutionError("connection_insecure");
  }
  const injectionHosts = findRunCredentialProvisionings(
    persistedRun.configurationSnapshot,
    persistedRun.runId,
  )
    .filter((entry) => entry.source === "api_connection")
    .map((entry) => entry.injection.host.toLowerCase());
  if (injectionHosts.some((host) => host !== sandbox.url.host)) {
    throw new ApiConnectionResolutionError("connection_host_mismatch");
  }
}

function artifactScope(claim: ClaimedEvaluationRun): ArtifactScope {
  return {
    tenantId: claim.persistedRun.runTenantId,
    evaluationId: claim.persistedRun.evaluationId,
    runId: claim.persistedRun.runId,
    attempt: claim.message.attempt,
  };
}

function workspaceArtifacts(
  deps: AttemptDeps,
  claim: ClaimedEvaluationRun,
  environment: EnvironmentHandle,
  manifest: EnvironmentManifest,
  redactor: AttemptRedactor,
): WorkspaceArtifacts {
  return {
    execution: deps.execution,
    environment,
    paths: manifest.cleanup.artifactPaths,
    scope: artifactScope(claim),
    store: deps.artifacts,
    redactor,
  };
}

function egressDiagnostics(
  drain: EgressRecordsDrain,
  egressUnavailable: boolean,
): ArtifactDiagnostic[] {
  return egressUnavailable || drain.droppedTargetApi > 0
    ? [{ path: "apiInteractions", reason: "collection_failed" }]
    : [];
}

function toObservedCommands(
  records: readonly MaterializedSetupCommand[],
): ObservedCommand[] {
  return records.map((record) => ({
    command: record.command,
    exitCode: record.exitCode,
    durationMs: record.durationMs,
  }));
}

function egressLogArtifacts(
  external: readonly ObservedApiInteraction[],
  drain: EgressRecordsDrain,
): Artifact[] {
  if (
    external.length === 0 &&
    drain.droppedTargetApi === 0 &&
    drain.droppedExternal === 0
  ) {
    return [];
  }
  return [
    {
      path: "logs/egress.json",
      content: new TextEncoder().encode(
        `${JSON.stringify(
          {
            records: external,
            droppedTargetApi: drain.droppedTargetApi,
            droppedExternal: drain.droppedExternal,
          },
          null,
          2,
        )}\n`,
      ),
      contentType: "application/json",
    },
  ];
}

function agentLogArtifacts(agentResult: AgentRunResult): Artifact[] {
  const encoder = new TextEncoder();
  return [
    {
      path: "logs/agent-stdout.log",
      content: encoder.encode(agentResult.stdout),
    },
    {
      path: "logs/agent-stderr.log",
      content: encoder.encode(agentResult.stderr),
    },
  ]
    .filter((log) => log.content.byteLength > 0)
    .map((log) => ({ ...log, contentType: "text/plain" }));
}

function buildObservedEvidence(input: {
  commands: ObservedCommand[];
  apiInteractions: ObservedApiInteraction[];
  artifacts: ArtifactReference[];
  artifactDiagnostics: ArtifactDiagnostic[];
}): EvaluationObservedEvidence {
  return {
    dependencies: [],
    commands: input.commands,
    sdkUsage: [],
    apiInteractions: input.apiInteractions,
    artifacts: input.artifacts,
    artifactDiagnostics: input.artifactDiagnostics,
  } satisfies EvaluationObservedEvidence;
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
  failure: RunStageFailure,
  fallbackEvidence: EvaluationObservedEvidence | null,
): EvaluationRunAttemptResult {
  return {
    ...failureResult(failure.failureCategory, failure.reason),
    outcome: failure.outcome,
    observedEvidence: failure.observedEvidence ?? fallbackEvidence,
  };
}

function toStageFailure(
  cause: unknown,
  observedEvidence: EvaluationObservedEvidence | null,
): RunStageFailure {
  return new RunStageFailure({
    outcome: "failed",
    ...summarizeStageError(cause),
    observedEvidence,
  });
}

const MAX_FAILURE_DETAIL_LENGTH = 300;

function describeFailureCause(cause: unknown): string | null {
  const message =
    cause instanceof Error
      ? cause.message
      : typeof cause === "string"
        ? cause
        : null;
  const trimmed = message?.trim() ?? "";
  return trimmed === "" ? null : trimmed.slice(0, MAX_FAILURE_DETAIL_LENGTH);
}

function summarizeStageError(cause: unknown): {
  failureCategory: EvaluationRunFailureCategory;
  reason: string;
  detail: string | null;
} {
  if (cause instanceof CredentialProvisioningError) {
    return {
      failureCategory: "environment",
      reason: cause.category,
      detail: null,
    };
  }

  if (cause instanceof EnvironmentMaterializationError) {
    return {
      failureCategory: "environment",
      reason: cause.category,
      detail: cause.detail,
    };
  }

  if (cause instanceof AgentRunMappingError) {
    return {
      failureCategory: "infrastructure",
      reason: cause.category,
      detail: null,
    };
  }

  if (cause instanceof GraderInputMappingError) {
    return {
      failureCategory: "grader",
      reason: `grader_${cause.failureCategory}`,
      detail: null,
    };
  }

  const detail = describeFailureCause(cause);
  return {
    failureCategory: "infrastructure",
    reason:
      detail === null ? "execution_failed" : `execution_failed: ${detail}`,
    detail,
  };
}
