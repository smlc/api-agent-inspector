import { isRecord } from "../common/guards.js";
import {
  normalizeImmutableVersionPin,
  validateImmutableVersionPin,
} from "../pins/immutable_version_pin.js";
import type { TaskTargetPin } from "../target/evaluation_target_configuration.js";

export const taskExpectedOutcomeKinds = [
  "api_interaction",
  "file",
  "agent_run",
] as const;

export type TaskExpectedOutcomeKind = (typeof taskExpectedOutcomeKinds)[number];

export interface ApiInteractionTaskExpectedOutcome {
  id: string;
  kind: "api_interaction";
  description: string;
  method: string;
  path: string;
  expectedStatusCode: number;
  requestBodyContains?: string;
  responseBodyContains?: string;
}

export interface FileTaskExpectedOutcome {
  id: string;
  kind: "file";
  description: string;
  path: string;
  contains?: string;
}

export interface AgentRunTaskExpectedOutcome {
  id: string;
  kind: "agent_run";
  description: string;
}

export type TaskExpectedOutcome =
  | ApiInteractionTaskExpectedOutcome
  | FileTaskExpectedOutcome
  | AgentRunTaskExpectedOutcome;

export interface EvaluationTaskDefinition {
  target: TaskTargetPin;
  instructionsTemplate: string;
  setupCommands: string[];
  testCommands: string[];
  expectedOutcomes: TaskExpectedOutcome[];
  fixturePaths: string[];
  graderIds: string[];
}

export interface TaskDefinitionValidationIssue {
  field: string;
  message: string;
}

const secretPlaceholder = /\{\{[^}]*?(api[_-]?key|credential|password|secret|token)[^}]*?\}\}/i;

function validateTaskText(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  if (typeof value !== "string" || value.trim() === "") {
    issues.push({ field, message: "must be a non-empty string" });
  }
}

function validateTaskCommands(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  if (!Array.isArray(value)) {
    issues.push({ field, message: "must be an array" });
    return;
  }

  value.forEach((command, index) => {
    validateTaskText(command, `${field}[${index}]`, issues);
  });
}

const httpMethodToken = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

function validateHttpMethod(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  validateTaskText(value, field, issues);
  if (
    typeof value === "string" &&
    value.trim() !== "" &&
    !httpMethodToken.test(value.trim())
  ) {
    issues.push({ field, message: "must be a valid HTTP method token" });
  }
}

function validateApiInteractionPath(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  validateTaskText(value, field, issues);
  if (typeof value === "string" && value.trim() !== "") {
    const path = value.trim();
    if (
      !path.startsWith("/") ||
      path.startsWith("//") ||
      path.includes("://") ||
      path.includes("\\")
    ) {
      issues.push({
        field,
        message: "must be a path starting with / without a scheme",
      });
    }
  }
}

const foreignOutcomeFieldsByKind: Record<TaskExpectedOutcomeKind, string[]> = {
  api_interaction: ["contains"],
  file: ["method", "expectedStatusCode", "requestBodyContains", "responseBodyContains"],
  agent_run: [
    "method",
    "path",
    "expectedStatusCode",
    "requestBodyContains",
    "responseBodyContains",
    "contains",
  ],
};

function validateRelativeTaskPath(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  validateTaskText(value, field, issues);
  if (typeof value === "string" && value.trim() !== "") {
    const path = value.trim();
    const hasParentSegment = path
      .split(/[\\/]/)
      .some((segment) => segment === "..");
    if (
      path.startsWith("/") ||
      path.startsWith("\\") ||
      /^[A-Za-z]:[\\/]/.test(path) ||
      hasParentSegment
    ) {
      issues.push({ field, message: "must be a relative path without parent traversal" });
    }
  }
}

export function validateEvaluationTaskDefinition(
  value: unknown,
): TaskDefinitionValidationIssue[] {
  const issues: TaskDefinitionValidationIssue[] = [];

  if (!isRecord(value)) {
    return [{ field: "task", message: "must be an object" }];
  }

  if (!isRecord(value.target)) {
    issues.push({ field: "target", message: "must be an object" });
  } else {
    validateTaskText(value.target.key, "target.key", issues);
    for (const issue of validateImmutableVersionPin(value.target.definition)) {
      issues.push({
        field: `target.definition.${issue.field}`,
        message: issue.message,
      });
    }
  }

  validateTaskText(value.instructionsTemplate, "instructionsTemplate", issues);
  if (
    typeof value.instructionsTemplate === "string" &&
    secretPlaceholder.test(value.instructionsTemplate)
  ) {
    issues.push({
      field: "instructionsTemplate",
      message: "must not contain secret placeholders",
    });
  }

  validateTaskCommands(value.setupCommands, "setupCommands", issues);
  validateTaskCommands(value.testCommands, "testCommands", issues);

  if (!Array.isArray(value.expectedOutcomes) || value.expectedOutcomes.length === 0) {
    issues.push({
      field: "expectedOutcomes",
      message: "must be a non-empty array",
    });
  } else {
    const seenOutcomeIds = new Set<string>();
    value.expectedOutcomes.forEach((outcome, index) => {
      if (!isRecord(outcome)) {
        issues.push({
          field: `expectedOutcomes[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateTaskText(outcome.id, `expectedOutcomes[${index}].id`, issues);
      if (typeof outcome.id === "string" && outcome.id.trim() !== "") {
        const outcomeId = outcome.id.trim();
        if (seenOutcomeIds.has(outcomeId)) {
          issues.push({
            field: `expectedOutcomes[${index}].id`,
            message: "must be unique",
          });
        } else {
          seenOutcomeIds.add(outcomeId);
        }
      }
      validateTaskText(
        outcome.description,
        `expectedOutcomes[${index}].description`,
        issues,
      );
      if (
        typeof outcome.kind !== "string" ||
        !taskExpectedOutcomeKinds.includes(outcome.kind as TaskExpectedOutcomeKind)
      ) {
        issues.push({
          field: `expectedOutcomes[${index}].kind`,
          message: "must be a supported outcome kind",
        });
        return;
      }
      for (const foreignField of foreignOutcomeFieldsByKind[
        outcome.kind as TaskExpectedOutcomeKind
      ]) {
        if (outcome[foreignField] !== undefined) {
          issues.push({
            field: `expectedOutcomes[${index}].${foreignField}`,
            message: `must not be present on a ${outcome.kind} outcome`,
          });
        }
      }
      if (outcome.kind === "api_interaction") {
        validateHttpMethod(outcome.method, `expectedOutcomes[${index}].method`, issues);
        validateApiInteractionPath(outcome.path, `expectedOutcomes[${index}].path`, issues);
        if (
          typeof outcome.expectedStatusCode !== "number" ||
          !Number.isInteger(outcome.expectedStatusCode) ||
          outcome.expectedStatusCode < 100 ||
          outcome.expectedStatusCode > 599
        ) {
          issues.push({
            field: `expectedOutcomes[${index}].expectedStatusCode`,
            message: "must be an integer HTTP status code",
          });
        }
        if (outcome.requestBodyContains !== undefined) {
          validateTaskText(
            outcome.requestBodyContains,
            `expectedOutcomes[${index}].requestBodyContains`,
            issues,
          );
        }
        if (outcome.responseBodyContains !== undefined) {
          validateTaskText(
            outcome.responseBodyContains,
            `expectedOutcomes[${index}].responseBodyContains`,
            issues,
          );
        }
      } else if (outcome.kind === "file") {
        validateRelativeTaskPath(outcome.path, `expectedOutcomes[${index}].path`, issues);
        if (outcome.contains !== undefined) {
          validateTaskText(
            outcome.contains,
            `expectedOutcomes[${index}].contains`,
            issues,
          );
        }
      }
    });
  }

  if (!Array.isArray(value.fixturePaths)) {
    issues.push({ field: "fixturePaths", message: "must be an array" });
  } else {
    value.fixturePaths.forEach((path, index) => {
      validateRelativeTaskPath(path, `fixturePaths[${index}]`, issues);
    });
  }

  if (!Array.isArray(value.graderIds) || value.graderIds.length === 0) {
    issues.push({ field: "graderIds", message: "must be a non-empty array" });
  } else {
    value.graderIds.forEach((graderId, index) => {
      validateTaskText(graderId, `graderIds[${index}]`, issues);
    });
  }

  return issues;
}

export function isEvaluationTaskDefinition(
  value: unknown,
): value is EvaluationTaskDefinition {
  return validateEvaluationTaskDefinition(value).length === 0;
}

export function normalizeEvaluationTaskDefinition(
  value: EvaluationTaskDefinition,
): EvaluationTaskDefinition {
  const issues = validateEvaluationTaskDefinition(value);
  if (issues.length > 0) {
    throw new TypeError(
      `Invalid evaluation task definition: ${issues.map((issue) => `${issue.field} ${issue.message}`).join(", ")}`,
    );
  }

  return {
    target: {
      key: value.target.key.trim(),
      definition: normalizeImmutableVersionPin(value.target.definition),
    },
    instructionsTemplate: value.instructionsTemplate.trim(),
    setupCommands: value.setupCommands.map((command) => command.trim()),
    testCommands: value.testCommands.map((command) => command.trim()),
    expectedOutcomes: value.expectedOutcomes.map((outcome) => {
      if (outcome.kind === "api_interaction") {
        return {
          id: outcome.id.trim(),
          kind: "api_interaction",
          description: outcome.description.trim(),
          method: outcome.method.trim().toUpperCase(),
          path: outcome.path.trim(),
          expectedStatusCode: outcome.expectedStatusCode,
          ...(outcome.requestBodyContains === undefined
            ? {}
            : { requestBodyContains: outcome.requestBodyContains }),
          ...(outcome.responseBodyContains === undefined
            ? {}
            : { responseBodyContains: outcome.responseBodyContains }),
        } satisfies ApiInteractionTaskExpectedOutcome;
      }
      if (outcome.kind === "file") {
        return {
          id: outcome.id.trim(),
          kind: "file",
          description: outcome.description.trim(),
          path: outcome.path.trim(),
          ...(outcome.contains === undefined
            ? {}
            : { contains: outcome.contains }),
        } satisfies FileTaskExpectedOutcome;
      }
      return {
        id: outcome.id.trim(),
        kind: "agent_run",
        description: outcome.description.trim(),
      } satisfies AgentRunTaskExpectedOutcome;
    }),
    fixturePaths: [...value.fixturePaths].map((path) => path.trim()).sort(),
    graderIds: [...value.graderIds].map((graderId) => graderId.trim()).sort(),
  };
}

export function serializeEvaluationTaskDefinition(
  value: EvaluationTaskDefinition,
): string {
  return JSON.stringify(normalizeEvaluationTaskDefinition(value));
}
