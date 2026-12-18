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

const text = gen.constantFrom("", " x ", "go test ./...", "echo hello");
const fixturePath = gen.constantFrom(
  "fixtures/api.json",
  "src/main.ts",
  "fixtures/v1..beta.json",
  "/abs.ts",
  "../secret.ts",
  "src\\..\\secret.ts",
);

const definitionFields = gen
  .record({
    instructionsTemplate: text,
    setupCommands: gen.array(text, { minLength: 0, maxLength: 3 }),
    testCommands: gen.array(text, { minLength: 0, maxLength: 3 }),
    fixturePaths: gen.array(fixturePath, { minLength: 0, maxLength: 3 }),
  })
  .map((fields) => ({
    ...validTaskDefinition,
    ...fields,
  }));

propTest(
  "valid task definitions round-trip and preserve their fields",
  { maxRuns: 400 },
  property(definitionFields, (value, cx) => {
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
    expect(
      normalized.instructionsTemplate,
      "instructions-trimmed",
    ).toBe(def.instructionsTemplate.trim());
    expect(
      normalized.fixturePaths,
      "fixture-paths-sorted",
    ).toEqual([...def.fixturePaths].map((path) => path.trim()).sort());
  }),
);
