import {
  isEvaluationObservedEvidence,
  normalizeEvaluationObservedEvidence,
  serializeEvaluationObservedEvidence,
  validateEvaluationObservedEvidence,
} from "./evaluation_observed_evidence.js";
import {
  isEvaluationTargetConfiguration,
  validateEvaluationTargetConfiguration,
} from "../target/evaluation_target_configuration.js";
import {
  validObservedEvidence,
} from "../fixtures/valid_contracts.js";
import {
  observedOnlyFixture,
} from "../fixtures/immutable_pins.js";
import { describe, expect, it } from "vitest";

describe("evaluation observed evidence", () => {
  it("validates observed evidence separately from target configuration", () => {
    expect(validateEvaluationObservedEvidence(validObservedEvidence)).toEqual([]);
    expect(isEvaluationObservedEvidence(validObservedEvidence)).toBe(true);
    expect(isEvaluationTargetConfiguration(validObservedEvidence)).toBe(false);
  });

  it("reports invalid observed evidence fields", () => {
    expect(
      validateEvaluationObservedEvidence({
        ...validObservedEvidence,
        runtime: { name: "", version: "" },
        commands: [{ command: "", exitCode: "0", durationMs: -1 }],
      }),
    ).toEqual([
      { field: "runtime.name", message: "must be a non-empty string" },
      { field: "runtime.version", message: "must be a non-empty string" },
      { field: "commands[0].command", message: "must be a non-empty string" },
      { field: "commands[0].exitCode", message: "must be a finite number" },
      { field: "commands[0].durationMs", message: "must not be negative" },
    ]);
  });

  it("normalizes observed values without converting them into target pins", () => {
    const evidence = {
      ...validObservedEvidence,
      dependencies: [
        { name: "z-package", version: "1.0.0" },
        { name: "a-package", version: "2.0.0" },
      ],
      sdkUsage: [
        { packageName: "z-sdk", version: null },
        { packageName: "a-sdk", version: "1.0.0" },
      ],
    };
    const normalized = normalizeEvaluationObservedEvidence(evidence);

    expect(normalized.dependencies.map((dependency) => dependency.name)).toEqual([
      "a-package",
      "z-package",
    ]);
    expect(normalized.sdkUsage.map((usage) => usage.packageName)).toEqual([
      "a-sdk",
      "z-sdk",
    ]);
    expect(serializeEvaluationObservedEvidence(evidence)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("accepts the observed-only fixture as evidence but not as a target", () => {
    expect(validateEvaluationObservedEvidence(observedOnlyFixture)).toEqual([]);
    expect(validateEvaluationTargetConfiguration(observedOnlyFixture)).not.toEqual([]);
  });

});
