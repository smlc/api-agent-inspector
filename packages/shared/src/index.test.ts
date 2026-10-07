import {
  isEvaluationObservedEvidence,
  isEvaluationCredentialProvisioning,
  isEvaluationTaskDefinition,
  isEvaluationTargetConfiguration,
  isImmutableVersionPin,
  normalizeEvaluationTargetConfiguration,
  normalizeEvaluationObservedEvidence,
  normalizeEvaluationCredentialProvisioning,
  normalizeEvaluationTaskDefinition,
  normalizeImmutableVersionPin,
  redactEnvironmentVariables,
  redactError,
  redactEvidenceValue,
  redactSecretText,
  serializeEvaluationObservedEvidence,
  serializeEvaluationCredentialProvisioning,
  serializeEvaluationTaskDefinition,
  serializeEvaluationTargetConfiguration,
  serializeImmutableVersionPin,
  validateEvaluationObservedEvidence,
  validateEvaluationCredentialProvisioning,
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

const validCredentialProvisioning = {
  authMethod: "bearer_token" as const,
  source: "credential_broker" as const,
  credentialRef: "credref_eval_01_run_01",
  scope: {
    tenantId: "tenant-01",
    evaluationId: "eval_01",
    runId: "run_01",
  },
  lifetime: {
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:15:00.000Z",
  },
  revocation: {
    revocable: true,
    revocationRef: "revoke_01",
  },
  audit: { auditId: "audit_01" },
  injection: { kind: "environment" as const, name: "ACME_API_TOKEN" },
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

  it("validates secret-free credential provisioning metadata", () => {
    expect(validateEvaluationCredentialProvisioning(validCredentialProvisioning)).toEqual([]);
    expect(isEvaluationCredentialProvisioning(validCredentialProvisioning)).toBe(true);
  });

  it("rejects raw credentials and invalid scope, lifetime, and injection data", () => {
    const issues = validateEvaluationCredentialProvisioning({
      ...validCredentialProvisioning,
      secret: "raw-secret",
      lifetime: {
        issuedAt: "2026-01-01T00:15:00.000Z",
        expiresAt: "2026-01-01T00:00:00.000Z",
      },
      injection: { kind: "file", path: "../token", mode: "0644" },
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        { field: "secret", message: "raw credential material is not allowed" },
        {
          field: "lifetime.expiresAt",
          message: "must be later than issuedAt",
        },
        {
          field: "injection.path",
          message: "must be an absolute path without parent traversal",
        },
        { field: "injection.mode", message: "must be 0600" },
      ]),
    );
  });

  it("normalizes credential lifetime and file injection deterministically", () => {
    const provisioning = {
      ...validCredentialProvisioning,
      credentialRef: " credref_01 ",
      injection: { kind: "file" as const, path: " /workspace/.credentials/api " , mode: "0600" as const },
    };
    const normalized = normalizeEvaluationCredentialProvisioning(provisioning);

    expect(normalized.credentialRef).toBe("credref_01");
    expect(normalized.lifetime.issuedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(normalized.injection).toEqual({
      kind: "file",
      path: "/workspace/.credentials/api",
      mode: "0600",
    });
    expect(serializeEvaluationCredentialProvisioning(provisioning)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("redacts known secrets and configured patterns while preserving context", () => {
    expect(
      redactSecretText(
        "Request failed for /v1/items: Authorization: Bearer live-secret-123; request_id=req_42",
        {
          knownSecretValues: ["live-secret-123"],
          patterns: [/req_[0-9]+/],
        },
      ),
    ).toBe(
      "Request failed for /v1/items: Authorization: Bearer [REDACTED]; request_id=[REDACTED]",
    );
    expect(redactSecretText("api_key=secret-value status=403")).toBe(
      "api_key=[REDACTED] status=403",
    );
  });

  it("redacts JSON-encoded secrets whose names are quoted", () => {
    expect(redactSecretText('{"api_key":"sk-live-111"}')).toBe(
      '{"api_key":[REDACTED]}',
    );
    expect(redactSecretText('{"authorization":"Bearer tok-abc"}')).toBe(
      '{"authorization":[REDACTED]}',
    );
    expect(redactSecretText('{"data":{"client_secret":"cs-9"}}')).toBe(
      '{"data":{"client_secret":[REDACTED]}}',
    );
    expect(redactSecretText('{"password": "p@ss w0rd", "token":"abc"}')).toBe(
      '{"password": [REDACTED], "token":[REDACTED]}',
    );
    expect(redactSecretText('{"nested":{"api_key":["a","b"]}}')).toBe(
      '{"nested":{"api_key":[REDACTED]}}',
    );
    expect(
      redactEvidenceValue({ body: '{"api_key":"sk-live-9","ok":1}' }),
    ).toEqual({ body: '{"api_key":[REDACTED],"ok":1}' });
  });

  it("keeps redaction stable when applied to already-redacted text", () => {
    const once = redactSecretText("api_key=secret-value status=403");
    expect(redactSecretText(once)).toBe(once);
    expect(
      redactSecretText(
        "Request failed: Authorization: Bearer live-secret-123",
        { knownSecretValues: ["live-secret-123"] },
      ),
    ).toBe("Request failed: Authorization: Bearer [REDACTED]");
  });

  it("redacts secret environment values by name and configured name", () => {
    expect(
      redactEnvironmentVariables(
        {
          ACME_API_TOKEN: "credential-value",
          PRIVATE_ENDPOINT: "https://example.test?token=inline-secret",
          LOG_LEVEL: "debug",
        },
        {
          secretEnvironmentVariableNames: ["PRIVATE_ENDPOINT"],
          knownSecretValues: ["credential-value"],
        },
      ),
    ).toEqual({
      ACME_API_TOKEN: "[REDACTED]",
      PRIVATE_ENDPOINT: "[REDACTED]",
      LOG_LEVEL: "debug",
    });
  });

  it("redacts nested evidence surfaces and errors", () => {
    const evidence = redactEvidenceValue(
      {
        stdout: "GET /v1/items returned 403; token=live-token",
        stderr: "connect failed; request=req-1",
        trace: [{ authorization: "Bearer raw-auth", detail: "retry in 2s" }],
        artifact: { content: "access_token: artifact-token" },
      },
      {
        knownSecretValues: ["live-token", "raw-auth", "artifact-token"],
        patterns: [/req-1/],
      },
    );

    expect(evidence).toEqual({
      stdout: "GET /v1/items returned 403; token=[REDACTED]",
      stderr: "connect failed; request=[REDACTED]",
      trace: [{ authorization: "[REDACTED]", detail: "retry in 2s" }],
      artifact: { content: "access_token: [REDACTED]" },
    });
    expect(
      redactError(new Error("API call failed with password=leaked; status 500")),
    ).toMatchObject({
      name: "Error",
      message: "API call failed with password=[REDACTED]; status 500",
    });
  });

  it("fails closed for binary artifacts and screenshots", () => {
    expect(() => redactEvidenceValue(new Uint8Array([1, 2, 3]))).toThrow(
      "Binary evidence must be sanitized by a media-aware processor before persistence",
    );
  });
});
