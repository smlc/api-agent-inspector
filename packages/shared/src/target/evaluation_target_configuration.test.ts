import {
  isEvaluationTargetConfiguration,
  normalizeEvaluationTargetConfiguration,
  serializeEvaluationTargetConfiguration,
  validateEvaluationTargetConfiguration,
} from "./evaluation_target_configuration.js";
import { validTargetConfiguration } from "../fixtures/valid_contracts.js";
import {
  completeTargetConfiguration,
  invalidTargetFixtures,
} from "../fixtures/immutable_pins.js";
import { describe, expect, it } from "vitest";

describe("evaluation target configuration", () => {
  it("validates a complete evaluation target configuration", () => {
    expect(
      validateEvaluationTargetConfiguration(validTargetConfiguration),
    ).toEqual([]);
    expect(isEvaluationTargetConfiguration(validTargetConfiguration)).toBe(
      true,
    );
  });

  it("reports invalid domain-specific target fields", () => {
    const issues = validateEvaluationTargetConfiguration({
      ...validTargetConfiguration,
      sdk: {
        ...validTargetConfiguration.sdk,
        packageName: "",
      },
      execution: {
        ...validTargetConfiguration.execution,
        timeoutMs: 0,
        resourceLimits: {
          ...validTargetConfiguration.execution.resourceLimits,
          memoryMb: -1,
        },
        networkPolicy: {
          allowInternet: "no",
          allowedHosts: [""],
        },
      },
    });

    expect(issues).toEqual([
      { field: "sdk.packageName", message: "must be a non-empty string" },
      {
        field: "execution.timeoutMs",
        message: "must be a positive finite number",
      },
      {
        field: "execution.resourceLimits.memoryMb",
        message: "must be a positive finite number",
      },
      {
        field: "execution.networkPolicy.allowInternet",
        message: "must be a boolean",
      },
      {
        field: "execution.networkPolicy.allowedHosts[0]",
        message: "must be a non-empty string",
      },
    ]);
  });

  it("rejects allowed hosts that are not bare hostnames", () => {
    const message =
      "must be a hostname without a scheme, path, or wildcard pattern";
    const issues = validateEvaluationTargetConfiguration({
      ...validTargetConfiguration,
      execution: {
        ...validTargetConfiguration.execution,
        networkPolicy: {
          ...validTargetConfiguration.execution.networkPolicy,
          allowedHosts: [
            "*.example.com",
            "https://api.example.com",
            "api.example.com/path",
          ],
        },
      },
    });

    expect(issues).toEqual([
      { field: "execution.networkPolicy.allowedHosts[0]", message },
      { field: "execution.networkPolicy.allowedHosts[1]", message },
      { field: "execution.networkPolicy.allowedHosts[2]", message },
    ]);
  });

  it("normalizes and serializes the complete target configuration", () => {
    const configuration = {
      ...validTargetConfiguration,
      execution: {
        ...validTargetConfiguration.execution,
        networkPolicy: {
          ...validTargetConfiguration.execution.networkPolicy,
          allowedHosts: [" docs.example.com ", "api.example.com"],
        },
      },
    };
    const normalized = normalizeEvaluationTargetConfiguration(configuration);

    expect(normalized.execution.networkPolicy.allowedHosts).toEqual([
      "api.example.com",
      "docs.example.com",
    ]);
    expect(serializeEvaluationTargetConfiguration(configuration)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("accepts the complete target fixture", () => {
    const serialized = serializeEvaluationTargetConfiguration(
      completeTargetConfiguration,
    );
    const decoded: unknown = JSON.parse(serialized);

    expect(validateEvaluationTargetConfiguration(decoded)).toEqual([]);
    expect(decoded).toEqual(
      normalizeEvaluationTargetConfiguration(completeTargetConfiguration),
    );
  });

  it.each(invalidTargetFixtures)(
    "rejects $name",
    ({ value, expectedField }) => {
      expect(
        validateEvaluationTargetConfiguration(value).map(
          (issue) => issue.field,
        ),
      ).toContain(expectedField);
    },
  );
});
