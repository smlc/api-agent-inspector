import type { EnvironmentManifest } from "@api-agent-inspector/execution";
import type {
  EvaluationAgentId,
  EvaluationConfigurationSnapshot,
  EvaluationTargetConfiguration,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import type { PersistedEvaluationRun } from "./repository.js";

const workspaceDirectory = "/workspace";
const instructionsFileName = "TASK.md";
const destroyOn = [
  "success",
  "failure",
  "timeout",
  "cancellation",
  "retry",
] as const;

export type EvaluationSpecificationErrorCategory =
  | "identity_mismatch"
  | "unknown_agent"
  | "unknown_harness"
  | "unknown_task"
  | "ambiguous_task"
  | "task_pin_mismatch"
  | "unknown_grader"
  | "grader_pin_mismatch";

export class EvaluationSpecificationError extends Error {
  constructor(readonly category: EvaluationSpecificationErrorCategory) {
    super(`Evaluation execution specification failed: ${category}`);
    this.name = "EvaluationSpecificationError";
  }
}

export interface EvaluationExecutionSpecification {
  target: EvaluationTargetConfiguration;
  taskDefinition: EvaluationTaskDefinition;
  manifest: EnvironmentManifest;
}

export interface EvaluationExecutionSpecificationResolver {
  resolve(
    persistedRun: PersistedEvaluationRun,
  ): EvaluationExecutionSpecification;
}

export interface AgentAvailability {
  has(agentId: EvaluationAgentId): boolean;
}

export interface EvaluationExecutionSpecificationInput {
  persistedRun: PersistedEvaluationRun;
  taskCatalog: ReadonlyMap<string, EvaluationTaskDefinition>;
  graderCatalog: ReadonlyMap<string, ImmutableVersionPin>;
  availableAgentIds: AgentAvailability;
}

export class StaticEvaluationExecutionSpecificationResolver implements EvaluationExecutionSpecificationResolver {
  constructor(
    private readonly input: Omit<
      EvaluationExecutionSpecificationInput,
      "persistedRun"
    >,
  ) {}

  resolve(
    persistedRun: PersistedEvaluationRun,
  ): EvaluationExecutionSpecification {
    return resolveEvaluationExecutionSpecification({
      ...this.input,
      persistedRun,
    });
  }
}

function pinsMatch(
  left: ImmutableVersionPin,
  right: ImmutableVersionPin,
): boolean {
  if (left.immutableRef !== right.immutableRef) {
    return false;
  }
  if (left.digest === undefined && right.digest === undefined) {
    return true;
  }
  if (left.digest === undefined || right.digest === undefined) {
    return false;
  }
  return left.digest.toLowerCase() === right.digest.toLowerCase();
}

export function resolveEvaluationExecutionSpecification(
  input: EvaluationExecutionSpecificationInput,
): EvaluationExecutionSpecification {
  const { persistedRun, taskCatalog, graderCatalog, availableAgentIds } = input;
  const snapshot = persistedRun.configurationSnapshot;

  if (persistedRun.runTenantId !== persistedRun.evaluationTenantId) {
    throw new EvaluationSpecificationError("identity_mismatch");
  }

  if (!snapshot.agentIds.includes(persistedRun.agentId)) {
    throw new EvaluationSpecificationError("identity_mismatch");
  }

  const matchingTasks = snapshot.tasks.filter(
    (task) => task.key === persistedRun.taskKey,
  );
  if (matchingTasks.length === 0) {
    throw new EvaluationSpecificationError("unknown_task");
  }
  if (matchingTasks.length > 1) {
    throw new EvaluationSpecificationError("ambiguous_task");
  }
  const taskSnapshot = matchingTasks[0];

  const taskDefinition = taskCatalog.get(persistedRun.taskKey);
  if (!taskDefinition) {
    throw new EvaluationSpecificationError("unknown_task");
  }

  if (taskDefinition.target.key !== persistedRun.taskKey) {
    throw new EvaluationSpecificationError("identity_mismatch");
  }

  if (!pinsMatch(taskDefinition.target.definition, taskSnapshot.definition)) {
    throw new EvaluationSpecificationError("task_pin_mismatch");
  }

  if (!taskDefinition.graderIds.includes(taskSnapshot.grader.id)) {
    throw new EvaluationSpecificationError("grader_pin_mismatch");
  }

  const registeredGraderPin = graderCatalog.get(taskSnapshot.grader.id);
  if (registeredGraderPin === undefined) {
    throw new EvaluationSpecificationError("unknown_grader");
  }

  if (!pinsMatch(registeredGraderPin, taskSnapshot.grader.version)) {
    throw new EvaluationSpecificationError("grader_pin_mismatch");
  }

  if (!availableAgentIds.has(persistedRun.agentId)) {
    throw new EvaluationSpecificationError("unknown_harness");
  }

  const target: EvaluationTargetConfiguration = {
    api: snapshot.shared.api,
    documentation: snapshot.shared.documentation,
    sdk: snapshot.shared.sdk,
    task: { key: taskSnapshot.key, definition: taskSnapshot.definition },
    grader: taskSnapshot.grader,
    execution: snapshot.shared.execution,
  };

  return {
    target,
    taskDefinition,
    manifest: buildEnvironmentManifest(
      target,
      taskDefinition,
      persistedRun.agentId,
      snapshot,
    ),
  };
}

function buildEnvironmentManifest(
  target: EvaluationTargetConfiguration,
  taskDefinition: EvaluationTaskDefinition,
  agentId: EvaluationAgentId,
  snapshot: EvaluationConfigurationSnapshot,
): EnvironmentManifest {
  return {
    target,
    agentId,
    ...(snapshot.agentProfiles === undefined
      ? {}
      : {
          agentProfile: snapshot.agentProfiles
            .filter((profile) => profile.agentId === agentId)
            .map((profile) => ({
              profileId: profile.profileId,
              provider: profile.provider,
              model: profile.model,
              reasoningEffort: profile.reasoningEffort,
            }))[0],
        }),
    repository: { kind: "empty", workingDirectory: workspaceDirectory },
    task: {
      scenario: renderInstructions(
        taskDefinition.instructionsTemplate,
        snapshot.scenario,
      ),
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
