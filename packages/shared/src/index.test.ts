import {
  isEvaluationTargetConfiguration,
  isImmutableVersionPin,
  normalizeEvaluationTargetConfiguration,
  normalizeImmutableVersionPin,
  serializeEvaluationTargetConfiguration,
  serializeImmutableVersionPin,
  validateEvaluationTargetConfiguration,
  validateImmutableVersionPin,
} from "./index.js";
import { describe, expect, it } from "vitest";

const validPin = {
  displayValue: " Go 1.24 ",
  immutableRef: " docker.io/library/golang@sha256:abc123 ",
  digest: `sha256:${"a".repeat(64)}`,
  source: " runtime registry ",
  owner: " platform ",
};

const validTargetConfiguration = {
  api: { ...validPin, displayValue: "2026-08-01" },
  documentation: { ...validPin, displayValue: "docs-2026-08-01" },
  sdk: {
    packageName: "acme-sdk",
    version: { ...validPin, displayValue: "4.2.0" },
  },
  task: {
    key: "core.create-resource",
    definition: { ...validPin, displayValue: "core-create-resource-v1" },
  },
  grader: {
    id: "builtin.api-readiness",
    version: { ...validPin, displayValue: "1.0.0" },
  },
  execution: {
    runtime: { ...validPin, displayValue: "go1.24" },
    timeoutMs: 300000,
    resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
    networkPolicy: {
      allowInternet: false,
      allowedHosts: ["api.example.com", "docs.example.com"],
    },
  },
};

describe("shared", () => {
  it("loads", () => {
    expect(true).toBe(true);
  });

  it("validates a complete immutable pin", () => {
    expect(validateImmutableVersionPin(validPin)).toEqual([]);
    expect(isImmutableVersionPin(validPin)).toBe(true);
  });

  it("rejects incomplete and mutable pins", () => {
    expect(
      validateImmutableVersionPin({
        ...validPin,
        displayValue: "",
        immutableRef: "latest",
        digest: "sha256:not-a-digest",
      }),
    ).toEqual([
      { field: "displayValue", message: "must be a non-empty string" },
      { field: "immutableRef", message: "must not use a mutable reference alias" },
      {
        field: "digest",
        message: "must be a SHA-256 digest in sha256:<hex> format",
      },
    ]);
  });

  it("rejects secret-like metadata", () => {
    expect(
      validateImmutableVersionPin({ ...validPin, source: "api-key registry" }),
    ).toContainEqual({ field: "source", message: "must not contain secret-like metadata" });
  });

  it("normalizes and serializes pins deterministically", () => {
    const normalized = normalizeImmutableVersionPin(validPin);

    expect(normalized).toEqual({
      displayValue: "Go 1.24",
      immutableRef: "docker.io/library/golang@sha256:abc123",
      digest: `sha256:${"a".repeat(64)}`,
      source: "runtime registry",
      owner: "platform",
    });
    expect(serializeImmutableVersionPin(validPin)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("changes the canonical serialization when the digest changes", () => {
    const changed = {
      ...validPin,
      digest: `sha256:${"b".repeat(64)}`,
    };

    expect(serializeImmutableVersionPin(validPin)).not.toBe(
      serializeImmutableVersionPin(changed),
    );
  });

  it("validates a complete evaluation target configuration", () => {
    expect(validateEvaluationTargetConfiguration(validTargetConfiguration)).toEqual([]);
    expect(isEvaluationTargetConfiguration(validTargetConfiguration)).toBe(true);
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
});
