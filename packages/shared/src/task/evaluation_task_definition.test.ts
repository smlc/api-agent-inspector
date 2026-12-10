import {
  isEvaluationTaskDefinition,
  normalizeEvaluationTaskDefinition,
  serializeEvaluationTaskDefinition,
  validateEvaluationTaskDefinition,
  type EvaluationTaskDefinition,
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
    const definition: EvaluationTaskDefinition = {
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

  it("round-trips every expected-outcome kind deterministically", () => {
    const definition: EvaluationTaskDefinition = {
      ...validTaskDefinition,
      expectedOutcomes: [
        {
          id: "resource-created",
          kind: "api_interaction",
          description: "Creates a resource.",
          method: "post",
          path: "/v1/resources",
          expectedStatusCode: 201,
          responseBodyContains: '"id"',
        },
        {
          id: "sdk-used",
          kind: "file",
          description: "Uses the SDK.",
          path: "src/main.ts",
          contains: "acme-sdk",
        },
        {
          id: "agent-finished",
          kind: "agent_run",
          description: "The agent completes.",
        },
      ],
    };

    expect(validateEvaluationTaskDefinition(definition)).toEqual([]);
    expect(isEvaluationTaskDefinition(definition)).toBe(true);

    const normalized = normalizeEvaluationTaskDefinition(definition);
    expect(normalized.expectedOutcomes[0]).toMatchObject({ method: "POST" });
    expect(normalized.expectedOutcomes[2]).toEqual({
      id: "agent-finished",
      kind: "agent_run",
      description: "The agent completes.",
    });
    expect(JSON.parse(serializeEvaluationTaskDefinition(definition))).toEqual(
      normalized,
    );
    expect(serializeEvaluationTaskDefinition(definition)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("rejects unsupported kinds and the legacy evidenceKind shape", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        { id: "a", kind: "unknown_kind", description: "x" },
        { id: "b", description: "y", evidenceKind: "api_interaction" },
      ],
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "expectedOutcomes[0].kind",
          message: "must be a supported outcome kind",
        },
        {
          field: "expectedOutcomes[1].kind",
          message: "must be a supported outcome kind",
        },
      ]),
    );
  });

  it("reports missing kind-required fields and invalid status codes", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        { id: "a", kind: "api_interaction", description: "x" },
        { id: "b", kind: "file", description: "y" },
        {
          id: "c",
          kind: "api_interaction",
          description: "z",
          method: "GET",
          path: "/v1/resources",
          expectedStatusCode: 201.5,
        },
      ],
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        { field: "expectedOutcomes[0].method", message: "must be a non-empty string" },
        { field: "expectedOutcomes[0].path", message: "must be a non-empty string" },
        {
          field: "expectedOutcomes[0].expectedStatusCode",
          message: "must be an integer HTTP status code",
        },
        { field: "expectedOutcomes[1].path", message: "must be a non-empty string" },
        {
          field: "expectedOutcomes[2].expectedStatusCode",
          message: "must be an integer HTTP status code",
        },
      ]),
    );
  });

  it("rejects absolute and traversing file outcome paths", () => {
    for (const path of [
      "/etc/passwd",
      "../secret.ts",
      "src/../../secret.ts",
      "src\\..\\secret.ts",
      "C:\\secret.ts",
      "\\secret.ts",
    ]) {
      const issues = validateEvaluationTaskDefinition({
        ...validTaskDefinition,
        expectedOutcomes: [
          { id: "f", kind: "file", description: "d", path },
        ],
      });

      expect(issues).toContainEqual({
        field: "expectedOutcomes[0].path",
        message: "must be a relative path without parent traversal",
      });
    }

    const validIssues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        {
          id: "f",
          kind: "file",
          description: "d",
          path: "fixtures/v1..beta.json",
        },
      ],
    });
    expect(validIssues).toEqual([]);
  });

  it("rejects scheme and relative api_interaction paths", () => {
    for (const path of [
      "https://api.example.com/v1/resources",
      "v1/resources",
      "//api.example.com/v1/resources",
    ]) {
      const issues = validateEvaluationTaskDefinition({
        ...validTaskDefinition,
        expectedOutcomes: [
          {
            id: "a",
            kind: "api_interaction",
            description: "d",
            method: "GET",
            path,
            expectedStatusCode: 200,
          },
        ],
      });

      expect(issues).toContainEqual({
        field: "expectedOutcomes[0].path",
        message: "must be a path starting with / without a scheme",
      });
    }
  });

  it("rejects invalid HTTP method tokens", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        {
          id: "a",
          kind: "api_interaction",
          description: "d",
          method: "BAD METHOD",
          path: "/v1/resources",
          expectedStatusCode: 200,
        },
      ],
    });

    expect(issues).toContainEqual({
      field: "expectedOutcomes[0].method",
      message: "must be a valid HTTP method token",
    });
  });

  it("rejects fields belonging to a different outcome kind", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        {
          id: "a",
          kind: "agent_run",
          description: "d",
          method: "GET",
          path: "/v1/resources",
        },
        {
          id: "b",
          kind: "file",
          description: "d",
          path: "src/main.ts",
          expectedStatusCode: 200,
        },
      ],
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "expectedOutcomes[0].method",
          message: "must not be present on a agent_run outcome",
        },
        {
          field: "expectedOutcomes[1].expectedStatusCode",
          message: "must not be present on a file outcome",
        },
      ]),
    );
  });

  it("rejects duplicate outcome ids", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        { id: "dup", kind: "agent_run", description: "a" },
        { id: "dup", kind: "file", description: "b", path: "src/main.ts" },
      ],
    });

    expect(issues).toContainEqual({
      field: "expectedOutcomes[1].id",
      message: "must be unique",
    });
  });

  it("rejects whitespace-only and non-string body markers", () => {
    const issues = validateEvaluationTaskDefinition({
      ...validTaskDefinition,
      expectedOutcomes: [
        {
          id: "a",
          kind: "api_interaction",
          description: "d",
          method: "POST",
          path: "/v1/resources",
          expectedStatusCode: 201,
          requestBodyContains: "   ",
          responseBodyContains: 42,
        },
        {
          id: "b",
          kind: "file",
          description: "d",
          path: "src/main.ts",
          contains: "",
        },
      ],
    });

    expect(issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining([
        "expectedOutcomes[0].requestBodyContains",
        "expectedOutcomes[0].responseBodyContains",
        "expectedOutcomes[1].contains",
      ]),
    );
  });

  it("preserves body markers verbatim on normalize", () => {
    const definition: EvaluationTaskDefinition = {
      ...validTaskDefinition,
      expectedOutcomes: [
        {
          id: "a",
          kind: "api_interaction",
          description: "d",
          method: "POST",
          path: "/v1/resources",
          expectedStatusCode: 201,
          requestBodyContains: ' {"name": "widget"} ',
        },
        {
          id: "b",
          kind: "file",
          description: "d",
          path: "src/main.ts",
          contains: " acme-sdk ",
        },
      ],
    };

    const normalized = normalizeEvaluationTaskDefinition(definition);
    expect(normalized.expectedOutcomes[0]).toMatchObject({
      requestBodyContains: ' {"name": "widget"} ',
    });
    expect(normalized.expectedOutcomes[1]).toMatchObject({
      contains: " acme-sdk ",
    });
  });

});
