import { isRecord } from "../common/guards.js";
import {
  normalizeImmutableVersionPin,
  validateImmutableVersionPin,
} from "../pins/immutable_version_pin.js";
import type { TaskTargetPin } from "../target/evaluation_target_configuration.js";

export interface TaskExpectedOutcome {
  id: string;
  description: string;
  evidenceKind: string;
}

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

function validateRelativeTaskPath(
  value: unknown,
  field: string,
  issues: TaskDefinitionValidationIssue[],
) {
  validateTaskText(value, field, issues);
  if (
    typeof value === "string" &&
    (value.trim().startsWith("/") || value.includes(".."))
  ) {
    issues.push({ field, message: "must be a relative path without parent traversal" });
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
    value.expectedOutcomes.forEach((outcome, index) => {
      if (!isRecord(outcome)) {
        issues.push({
          field: `expectedOutcomes[${index}]`,
          message: "must be an object",
        });
        return;
      }
      validateTaskText(outcome.id, `expectedOutcomes[${index}].id`, issues);
      validateTaskText(
        outcome.description,
        `expectedOutcomes[${index}].description`,
        issues,
      );
      validateTaskText(
        outcome.evidenceKind,
        `expectedOutcomes[${index}].evidenceKind`,
        issues,
      );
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
    expectedOutcomes: value.expectedOutcomes.map((outcome) => ({
      id: outcome.id.trim(),
      description: outcome.description.trim(),
      evidenceKind: outcome.evidenceKind.trim(),
    })),
    fixturePaths: [...value.fixturePaths].map((path) => path.trim()).sort(),
    graderIds: [...value.graderIds].map((graderId) => graderId.trim()).sort(),
  };
}

export function serializeEvaluationTaskDefinition(
  value: EvaluationTaskDefinition,
): string {
  return JSON.stringify(normalizeEvaluationTaskDefinition(value));
}
