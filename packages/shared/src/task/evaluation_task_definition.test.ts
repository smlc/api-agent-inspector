import {
  isEvaluationTaskDefinition,
  normalizeEvaluationTaskDefinition,
  serializeEvaluationTaskDefinition,
  validateEvaluationTaskDefinition,
} from "./evaluation_task_definition.js";
import {
  validTaskDefinition,
} from "../fixtures/valid_contracts.js";
import { describe, expect, it } from "vitest";

describe("evaluation task definition", () => {
  it("validates a versioned task definition", () => {
    expect(validateEvaluationTaskDefinition(validTaskDefinition)).toEqual([]);
    expect(isEvaluationTaskDefinition(validTaskDefinition)).toBe(true);
  });

  it("rejects secret placeholders and incomplete task definitions", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      instructionsTemplate: "Use {{api_key}} to call the API.",
      expectedOutcomes: [],
      fixturePaths: ["../secrets.json"],
      graderIds: [],
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "instructionsTemplate",
          message: "must not contain secret placeholders",
        },
        { field: "expectedOutcomes", message: "must be a non-empty array" },
        {
          field: "fixturePaths[0]",
          message: "must be a relative path without parent traversal",
        },
        { field: "graderIds", message: "must be a non-empty array" },
      ]),
    );
  });

  it("normalizes and serializes task definitions deterministically", () => {
    const definition = {
      ...validTaskDefinition,
      fixturePaths: [" z.json ", "a.json"],
      graderIds: ["z-grader", "a-grader"],
    };
    const normalized = normalizeEvaluationTaskDefinition(definition);

    expect(normalized.fixturePaths).toEqual(["a.json", "z.json"]);
    expect(normalized.graderIds).toEqual(["a-grader", "z-grader"]);
    expect(serializeEvaluationTaskDefinition(definition)).toBe(
      JSON.stringify(normalized),
    );
  });

});
