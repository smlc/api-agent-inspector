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
import { validObservedEvidence } from "../fixtures/valid_contracts.js";
import { observedOnlyFixture } from "../fixtures/immutable_pins.js";
import { describe, expect, it } from "vitest";

describe("evaluation observed evidence", () => {
  it("validates observed evidence separately from target configuration", () => {
    expect(validateEvaluationObservedEvidence(validObservedEvidence)).toEqual(
      [],
    );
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

    expect(
      normalized.dependencies.map((dependency) => dependency.name),
    ).toEqual(["a-package", "z-package"]);
    expect(normalized.sdkUsage.map((usage) => usage.packageName)).toEqual([
      "a-sdk",
      "z-sdk",
    ]);
    expect(serializeEvaluationObservedEvidence(evidence)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("accepts recorded interaction details and preserves them on normalize", () => {
    const evidence = {
      ...validObservedEvidence,
      apiInteractions: [
        {
          method: "post",
          path: "/v1/resources",
          statusCode: 201,
          host: " API.Example.COM ",
          requestBody: ' {"name":"widget"} ',
          responseBody: '{"id":"res_01"}',
          durationMs: 42,
        },
      ],
    };

    expect(validateEvaluationObservedEvidence(evidence)).toEqual([]);

    const normalized = normalizeEvaluationObservedEvidence(evidence);
    expect(normalized.apiInteractions[0]).toEqual({
      method: "POST",
      path: "/v1/resources",
      statusCode: 201,
      host: "api.example.com",
      requestBody: ' {"name":"widget"} ',
      responseBody: '{"id":"res_01"}',
      durationMs: 42,
    });
    expect(JSON.parse(serializeEvaluationObservedEvidence(evidence))).toEqual(
      normalized,
    );
  });

  it("keeps legacy three-field interactions unchanged on normalize", () => {
    const evidence = {
      ...validObservedEvidence,
      apiInteractions: [
        { method: "GET", path: "/v1/resources", statusCode: 200 },
      ],
    };

    const normalized = normalizeEvaluationObservedEvidence(evidence);
    expect(normalized.apiInteractions[0]).toEqual({
      method: "GET",
      path: "/v1/resources",
      statusCode: 200,
    });
    expect(normalized.apiInteractions[0]).not.toHaveProperty("host");
    expect(normalized.apiInteractions[0]).not.toHaveProperty("requestBody");
    expect(normalized.apiInteractions[0]).not.toHaveProperty("durationMs");
  });

  it("rejects invalid recorded interaction details", () => {
    const issues = validateEvaluationObservedEvidence({
      ...validObservedEvidence,
      apiInteractions: [
        {
          method: "GET",
          path: "/v1/resources",
          statusCode: 200,
          host: "",
          requestBody: 42,
          responseBody: null,
          durationMs: -1,
        },
      ],
    });

    expect(issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining([
        "apiInteractions[0].host",
        "apiInteractions[0].requestBody",
        "apiInteractions[0].responseBody",
        "apiInteractions[0].durationMs",
      ]),
    );
  });

  it("rejects invalid interaction methods, status codes, and hosts", () => {
    const issues = validateEvaluationObservedEvidence({
      ...validObservedEvidence,
      apiInteractions: [
        {
          method: "BAD METHOD",
          path: "/v1/resources",
          statusCode: 201.5,
          host: "https://api.example.com",
        },
      ],
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "apiInteractions[0].method",
          message: "must be a valid HTTP method token",
        },
        {
          field: "apiInteractions[0].statusCode",
          message: "must be an integer HTTP status code",
        },
        { field: "apiInteractions[0].host", message: "must be a valid host" },
      ]),
    );

    for (const statusCode of [-1, 99, 600, "201"]) {
      const statusIssues = validateEvaluationObservedEvidence({
        ...validObservedEvidence,
        apiInteractions: [{ method: "GET", path: "/v1/resources", statusCode }],
      });
      expect(statusIssues).toContainEqual({
        field: "apiInteractions[0].statusCode",
        message: "must be an integer HTTP status code",
      });
    }
  });

  it("accepts evidence without repository or runtime observations", () => {
    const unobserved = {
      dependencies: validObservedEvidence.dependencies,
      commands: validObservedEvidence.commands,
      sdkUsage: validObservedEvidence.sdkUsage,
      apiInteractions: validObservedEvidence.apiInteractions,
      artifacts: validObservedEvidence.artifacts,
    };
    expect(validateEvaluationObservedEvidence(unobserved)).toEqual([]);
    const normalized = normalizeEvaluationObservedEvidence(unobserved);
    expect(normalized).not.toHaveProperty("repository");
    expect(normalized).not.toHaveProperty("runtime");
    expect(JSON.parse(serializeEvaluationObservedEvidence(unobserved))).toEqual(
      normalized,
    );
  });

  it("rejects null repository and runtime", () => {
    const issues = validateEvaluationObservedEvidence({
      ...validObservedEvidence,
      repository: null,
      runtime: null,
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        { field: "repository", message: "must be an object" },
        { field: "runtime", message: "must be an object" },
      ]),
    );
  });

  it("accepts the observed-only fixture as evidence but not as a target", () => {
    expect(validateEvaluationObservedEvidence(observedOnlyFixture)).toEqual([]);
    expect(
      validateEvaluationTargetConfiguration(observedOnlyFixture),
    ).not.toEqual([]);
  });
});

describe("artifact diagnostics", () => {
  it("accepts diagnostics for refused and uncollected artifacts", () => {
    const evidence = {
      ...validObservedEvidence,
      artifactDiagnostics: [
        {
          path: "/workspace/logo.png",
          reason: "binary_not_sanitizable" as const,
        },
        { path: "/workspace/notes.txt", reason: "collection_failed" as const },
      ],
    };

    expect(validateEvaluationObservedEvidence(evidence)).toEqual([]);
    expect(
      normalizeEvaluationObservedEvidence(evidence).artifactDiagnostics,
    ).toEqual(evidence.artifactDiagnostics);
  });

  it("rejects unknown diagnostic reasons and missing paths", () => {
    const issues = validateEvaluationObservedEvidence({
      ...validObservedEvidence,
      artifactDiagnostics: [{ path: "", reason: "leaked_secret" }],
    });

    expect(issues.map((issue) => issue.field)).toEqual([
      "artifactDiagnostics[0].path",
      "artifactDiagnostics[0].reason",
    ]);
  });

  it("keeps evidence without diagnostics unchanged on normalize", () => {
    expect(
      normalizeEvaluationObservedEvidence(validObservedEvidence),
    ).not.toHaveProperty("artifactDiagnostics");
  });

  it("rejects artifact references without a digest or redaction status", () => {
    const issues = validateEvaluationObservedEvidence({
      ...validObservedEvidence,
      artifacts: [
        { storage: "r2", key: "k", contentType: "text/plain", size: 1 },
      ],
    });

    expect(issues.map((issue) => issue.field)).toEqual([
      "artifacts[0].sha256",
      "artifacts[0].redaction",
    ]);
  });
});
