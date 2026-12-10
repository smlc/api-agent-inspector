import { expect } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { validTaskDefinition } from "../fixtures/valid_contracts.js";
import {
  isEvaluationTaskDefinition,
  normalizeEvaluationTaskDefinition,
  serializeEvaluationTaskDefinition,
  validateEvaluationTaskDefinition,
  type EvaluationTaskDefinition,
} from "./evaluation_task_definition.js";

const description = gen.constantFrom("creates", "checks", "", " x ");
const marker = gen.option(gen.constantFrom(" x ", " x ", "marker", ""), {
  nil: undefined,
});

const apiOutcome = gen.record({
  id: gen.constantFrom("a", "b"),
  kind: gen.constantFrom("api_interaction"),
  description,
  method: gen.constantFrom("POST", "post", "GET", "M-SEARCH", "BAD METHOD", ""),
  path: gen.constantFrom(
    "/v1/resources",
    "/v1/x?y=1",
    "v1/resources",
    "https://api.example.com/v1/resources",
  ),
  expectedStatusCode: gen.constantFrom(201, 200, 99, 201.5),
  requestBodyContains: marker,
  responseBodyContains: marker,
});

const fileOutcome = gen.record({
  id: gen.constantFrom("a", "b"),
  kind: gen.constantFrom("file"),
  description,
  path: gen.constantFrom(
    "src/main.ts",
    "fixtures/v1..beta.json",
    "/abs.ts",
    "../secret.ts",
    "src\\..\\secret.ts",
  ),
  contains: marker,
});

const agentRunOutcome = gen.record({
  id: gen.constantFrom("a", "b"),
  kind: gen.constantFrom("agent_run"),
  description,
});

const outcome = gen.oneOf([apiOutcome, fileOutcome, agentRunOutcome]);

const definition = gen
  .array(outcome, { minLength: 1, maxLength: 2 })
  .map((expectedOutcomes) => ({
    ...validTaskDefinition,
    expectedOutcomes,
  }));

propTest(
  "valid task definitions round-trip and preserve outcome fields",
  { maxRuns: 400 },
  property(definition, (value, cx) => {
    const candidate: unknown = value;
    const issues = validateEvaluationTaskDefinition(candidate);
    cx.collect(issues.length === 0 ? "valid" : "invalid");
    expect(isEvaluationTaskDefinition(candidate), "is-agrees-with-validate").toBe(
      issues.length === 0,
    );
    if (issues.length > 0) {
      return;
    }

    const def = candidate as EvaluationTaskDefinition;
    const normalized = normalizeEvaluationTaskDefinition(def);
    expect(
      JSON.parse(serializeEvaluationTaskDefinition(def)),
      "serialize-parse-round-trip",
    ).toEqual(normalized);
    expect(
      serializeEvaluationTaskDefinition(def),
      "serialize-is-stringify-of-normalize",
    ).toBe(JSON.stringify(normalized));

    normalized.expectedOutcomes.forEach((normalizedOutcome, index) => {
      const input = def.expectedOutcomes[index];
      if (normalizedOutcome.kind === "api_interaction" && input.kind === "api_interaction") {
        expect(normalizedOutcome.method, "method-uppercased").toBe(
          input.method.trim().toUpperCase(),
        );
        expect(
          normalizedOutcome.requestBodyContains,
          "request-marker-verbatim",
        ).toBe(input.requestBodyContains);
        expect(
          normalizedOutcome.responseBodyContains,
          "response-marker-verbatim",
        ).toBe(input.responseBodyContains);
        expect(
          normalizedOutcome.expectedStatusCode,
          "expected-status-preserved",
        ).toBe(input.expectedStatusCode);
      }
      if (normalizedOutcome.kind === "file" && input.kind === "file") {
        expect(normalizedOutcome.contains, "contains-verbatim").toBe(input.contains);
      }
    });
  }),
);
