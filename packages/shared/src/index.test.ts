import {
  isEvaluationObservedEvidence,
  isEvaluationTaskDefinition,
  isEvaluationTargetConfiguration,
  isImmutableVersionPin,
  normalizeEvaluationTargetConfiguration,
  normalizeEvaluationObservedEvidence,
  normalizeEvaluationTaskDefinition,
  normalizeImmutableVersionPin,
  serializeEvaluationObservedEvidence,
  serializeEvaluationTaskDefinition,
  serializeEvaluationTargetConfiguration,
  serializeImmutableVersionPin,
  validateEvaluationObservedEvidence,
  validateEvaluationTaskDefinition,
  validateEvaluationTargetConfiguration,
  validateImmutableVersionPin,
} from "./index.js";
import {
  completeTargetConfiguration,
  invalidTargetFixtures,
  observedOnlyFixture,
} from "./fixtures/immutable_pins.js";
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

const validObservedEvidence = {
  repository: { snapshotDigest: "sha256:repository" },
  runtime: { name: "go", version: "1.24.0" },
  dependencies: [{ name: "acme-sdk", version: "4.2.0" }],
  commands: [{ command: "go test ./...", exitCode: 0, durationMs: 1200 }],
  sdkUsage: [{ packageName: "acme-sdk", version: "4.2.0" }],
  apiInteractions: [{ method: "post", path: "/v1/resources", statusCode: 201 }],
  artifacts: [
    {
      storage: "r2" as const,
      key: "tenant/evaluation/run/result.txt",
      contentType: "text/plain",
      size: 42,
    },
  ],
};

const validTaskDefinition = {
  target: {
    key: "core.create-resource",
    definition: { ...validPin, displayValue: "core-create-resource-v1" },
  },
  instructionsTemplate: "Build the requested resource service for this scenario: {{scenario}}",
  setupCommands: ["go mod init example.com/app"],
  testCommands: ["go test ./..."],
  expectedOutcomes: [
    {
      id: "resource-created",
      description: "The API creates the requested resource.",
      evidenceKind: "api_response",
    },
  ],
  fixturePaths: ["fixtures/api.json"],
  graderIds: ["builtin.api-readiness"],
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

  it("accepts the complete target fixture", () => {
    const serialized = serializeEvaluationTargetConfiguration(completeTargetConfiguration);
    const decoded: unknown = JSON.parse(serialized);

    expect(validateEvaluationTargetConfiguration(decoded)).toEqual([]);
    expect(decoded).toEqual(
      normalizeEvaluationTargetConfiguration(completeTargetConfiguration),
    );
  });

  it.each(invalidTargetFixtures)("rejects $name", ({ value, expectedField }) => {
    expect(validateEvaluationTargetConfiguration(value).map((issue) => issue.field)).toContain(
      expectedField,
    );
  });

  it("accepts the observed-only fixture as evidence but not as a target", () => {
    expect(validateEvaluationObservedEvidence(observedOnlyFixture)).toEqual([]);
    expect(validateEvaluationTargetConfiguration(observedOnlyFixture)).not.toEqual([]);
  });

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
