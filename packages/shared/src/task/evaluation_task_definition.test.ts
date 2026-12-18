import {
  isEvaluationTaskDefinition,
  normalizeEvaluationTaskDefinition,
  serializeEvaluationTaskDefinition,
  validateEvaluationTaskDefinition,
  type EvaluationTaskDefinition,
} from "./evaluation_task_definition.js";
import { validTaskDefinition } from "../fixtures/valid_contracts.js";
import { describe, expect, it } from "vitest";

describe("evaluation task definition", () => {
  it("validates a versioned task definition", () => {
    expect(validateEvaluationTaskDefinition(validTaskDefinition)).toEqual([]);
    expect(isEvaluationTaskDefinition(validTaskDefinition)).toBe(true);
  });

  it("rejects secret placeholders and invalid fixture paths", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      instructionsTemplate: "Use {{api_key}} to call the API.",
      fixturePaths: ["../secrets.json"],
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "instructionsTemplate",
          message: "must not contain secret placeholders",
        },
        {
          field: "fixturePaths[0]",
          message: "must be a relative path without parent traversal",
        },
      ]),
    );
  });

  it("rejects missing required fields", () => {
    const issues = validateEvaluationTaskDefinition({
      target: { key: "", definition: {} },
      instructionsTemplate: "",
      setupCommands: [""],
      testCommands: [""],
      fixturePaths: "not-an-array",
    });

    expect(issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining([
        "target.key",
        "target.definition.displayValue",
        "target.definition.immutableRef",
        "instructionsTemplate",
        "setupCommands[0]",
        "testCommands[0]",
        "fixturePaths",
      ]),
    );
  });

  it.each([
    "/etc/passwd",
    "../secret.ts",
    "src/../../secret.ts",
    "src\\..\\secret.ts",
    "C:\\secret.ts",
    "\\secret.ts",
  ])("rejects absolute and traversing fixture path %s", (path) => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      fixturePaths: [path],
    });

    expect(issues).toContainEqual({
      field: "fixturePaths[0]",
      message: "must be a relative path without parent traversal",
    });
  });

  it("accepts relative fixture paths containing dots", () => {
    expect(
      validateEvaluationTaskDefinition({
        ...validTaskDefinition,
        fixturePaths: ["fixtures/v1..beta.json"],
      }),
    ).toEqual([]);
  });

  it("ignores legacy expectation and grader fields", () => {
    const legacy = {
      ...validTaskDefinition,
      expectedOutcomes: [],
      graderIds: [],
    };

    expect(validateEvaluationTaskDefinition(legacy)).toEqual([]);
    expect(isEvaluationTaskDefinition(legacy)).toBe(true);
    expect(
      normalizeEvaluationTaskDefinition(legacy as EvaluationTaskDefinition),
    ).not.toHaveProperty("expectedOutcomes");
    expect(
      normalizeEvaluationTaskDefinition(legacy as EvaluationTaskDefinition),
    ).not.toHaveProperty("graderIds");
  });

  it("normalizes and serializes task definitions deterministically", () => {
    const definition: EvaluationTaskDefinition = {
      ...validTaskDefinition,
      instructionsTemplate: "  Implement {{scenario}}  ",
      setupCommands: ["  go mod init example.com/app  "],
      testCommands: ["  go test ./...  "],
      fixturePaths: [" z.json ", "a.json"],
    };
    const normalized = normalizeEvaluationTaskDefinition(definition);

    expect(normalized.instructionsTemplate).toBe("Implement {{scenario}}");
    expect(normalized.setupCommands).toEqual(["go mod init example.com/app"]);
    expect(normalized.testCommands).toEqual(["go test ./..."]);
    expect(normalized.fixturePaths).toEqual(["a.json", "z.json"]);
    expect(serializeEvaluationTaskDefinition(definition)).toBe(
      JSON.stringify(normalized),
    );
  });
});
