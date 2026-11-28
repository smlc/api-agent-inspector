import type {
  EvaluationConfigurationSnapshot,
  EvaluationObservedEvidence,
  EvaluationTargetConfiguration,
  ImmutableVersionPin,
} from "../index.js";
import { validCredentialProvisioning } from "./valid_contracts.js";

const digest = `sha256:${"a".repeat(64)}`;

function pin(displayValue: string, immutableRef: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef,
    digest,
    source: "fixture registry",
    owner: "fixture owner",
  };
}

export const completeTargetConfiguration: EvaluationTargetConfiguration = {
  api: pin("2026-08-01", "api:2026-08-01"),
  documentation: pin("docs-2026-08-01", "docs:2026-08-01"),
  sdk: {
    packageName: "acme-sdk",
    version: pin("4.2.0", "sdk:acme:4.2.0"),
  },
  task: {
    key: "core.create-resource",
    definition: pin("core-create-resource-v1", "task:core.create-resource:v1"),
  },
  grader: {
    id: "builtin.api-readiness",
    version: pin("1.0.0", "grader:builtin.api-readiness:1.0.0"),
  },
  execution: {
    runtime: pin("go1.24", "runtime:go1.24"),
    timeoutMs: 300000,
    resourceLimits: {
      cpuCores: 2,
      memoryMb: 1024,
      diskMb: 2048,
    },
    networkPolicy: {
      allowInternet: false,
      allowedHosts: ["api.example.com", "docs.example.com"],
    },
  },
};

export const completeConfigurationSnapshot: EvaluationConfigurationSnapshot = {
  apiId: "api_123456789012345",
  agentIds: ["codex", "claude-code"],
  areaIds: ["core", "sdk"],
  authentication: { method: "bearer_token" },
  apiConnection: { credentialRef: "apiconn:api_123456789012345:v1", version: 1 },
  sandbox: { url: "https://sandbox.acme.test" },
  webhook: { event: "resource.created", trigger: "sandbox_transaction" },
  scenario: "Create a resource",
  shared: {
    api: completeTargetConfiguration.api,
    documentation: completeTargetConfiguration.documentation,
    sdk: completeTargetConfiguration.sdk,
    execution: completeTargetConfiguration.execution,
  },
  tasks: [
    {
      key: completeTargetConfiguration.task.key,
      definition: completeTargetConfiguration.task.definition,
      grader: completeTargetConfiguration.grader,
    },
  ],
  credentialProvisioning: [validCredentialProvisioning],
};

export const invalidConfigurationSnapshotFixtures: ReadonlyArray<{
  name: string;
  value: unknown;
  expectedField: string;
}> = [
  {
    name: "missing shared pins",
    value: { ...completeConfigurationSnapshot, shared: undefined },
    expectedField: "shared",
  },
  {
    name: "empty tasks",
    value: { ...completeConfigurationSnapshot, tasks: [] },
    expectedField: "tasks",
  },
  {
    name: "duplicate task key",
    value: {
      ...completeConfigurationSnapshot,
      tasks: [
        completeConfigurationSnapshot.tasks[0],
        completeConfigurationSnapshot.tasks[0],
      ],
    },
    expectedField: "tasks[1].key",
  },
  {
    name: "invalid shared execution policy",
    value: {
      ...completeConfigurationSnapshot,
      shared: {
        ...completeConfigurationSnapshot.shared,
        execution: {
          ...completeConfigurationSnapshot.shared.execution,
          timeoutMs: 0,
        },
      },
    },
    expectedField: "shared.execution.timeoutMs",
  },
  {
    name: "unsupported agent id",
    value: { ...completeConfigurationSnapshot, agentIds: ["unknown"] },
    expectedField: "agentIds[0]",
  },
  {
    name: "raw credential material",
    value: {
      ...completeConfigurationSnapshot,
      credentialProvisioning: [{ ...validCredentialProvisioning, value: "super-secret" }],
    },
    expectedField: "credentialProvisioning[0].value",
  },
  {
    name: "missing API connection reference",
    value: { ...completeConfigurationSnapshot, apiConnection: undefined },
    expectedField: "apiConnection",
  },
  {
    name: "API connection reference with a mismatched version",
    value: {
      ...completeConfigurationSnapshot,
      apiConnection: { credentialRef: "apiconn:api_123456789012345:v2", version: 1 },
    },
    expectedField: "apiConnection",
  },
  {
    name: "API connection headers inside the snapshot",
    value: {
      ...completeConfigurationSnapshot,
      apiConnection: {
        credentialRef: "apiconn:api_123456789012345:v1",
        version: 1,
        encryptedHeaders: "ciphertext",
      },
    },
    expectedField: "apiConnection.encryptedHeaders",
  },
];

export const observedOnlyFixture: EvaluationObservedEvidence = {
  repository: { snapshotDigest: "sha256:repository" },
  runtime: { name: "go", version: "1.24.0" },
  dependencies: [{ name: "acme-sdk", version: "4.2.0" }],
  commands: [{ command: "go test ./...", exitCode: 0, durationMs: 1200 }],
  sdkUsage: [{ packageName: "acme-sdk", version: "4.2.0" }],
  apiInteractions: [{ method: "POST", path: "/v1/resources", statusCode: 201 }],
  artifacts: [
    {
      storage: "r2",
      key: "tenant/evaluation/run/result.txt",
      contentType: "text/plain",
      size: 42,
      sha256: "ab".repeat(32),
      redaction: "none",
    },
  ],
};

export const invalidTargetFixtures: ReadonlyArray<{
  name: string;
  value: unknown;
  expectedField: string;
}> = [
  {
    name: "missing API pin",
    value: { ...completeTargetConfiguration, api: undefined },
    expectedField: "api.displayValue",
  },
  {
    name: "missing SDK package",
    value: {
      ...completeTargetConfiguration,
      sdk: { ...completeTargetConfiguration.sdk, packageName: "" },
    },
    expectedField: "sdk.packageName",
  },
  {
    name: "missing task definition",
    value: {
      ...completeTargetConfiguration,
      task: { ...completeTargetConfiguration.task, definition: undefined },
    },
    expectedField: "task.definition.displayValue",
  },
  {
    name: "missing grader ID",
    value: {
      ...completeTargetConfiguration,
      grader: { ...completeTargetConfiguration.grader, id: "" },
    },
    expectedField: "grader.id",
  },
  {
    name: "invalid execution policy",
    value: {
      ...completeTargetConfiguration,
      execution: {
        ...completeTargetConfiguration.execution,
        timeoutMs: 0,
        networkPolicy: {
          allowInternet: "no",
          allowedHosts: [""],
        },
      },
    },
    expectedField: "execution.timeoutMs",
  },
  {
    name: "observed values are not target pins",
    value: observedOnlyFixture,
    expectedField: "api.displayValue",
  },
  {
    name: "secret-like metadata",
    value: {
      ...completeTargetConfiguration,
      api: { ...completeTargetConfiguration.api, source: "api-key registry" },
    },
    expectedField: "api.source",
  },
];
