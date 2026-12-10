import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
} from "@api-agent-inspector/agents";
import { mapEnvironmentManifestToAgentRun } from "@api-agent-inspector/agents";
import type { EnvironmentManifest } from "@api-agent-inspector/execution";
import type {
  EvaluationCredentialProvisioning,
  EvaluationObservedEvidence,
  EvaluationTargetConfiguration,
  EvaluationTaskDefinition,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import type {
  Grader,
  GraderInput,
  GraderResult,
} from "@api-agent-inspector/graders";
import { mapResolvedInputsToGraderInput } from "@api-agent-inspector/graders";
import { describe, expect, it } from "vitest";
import {
  CredentialProvisioningError,
  provisionAgentRunCredentials,
} from "./credential_provider.js";
import { FakeCredentialProvider } from "./testing/fake_credential_provider.js";
import { InMemoryExecutionEnvironment } from "./testing/in_memory_execution_environment.js";

const evaluationId = "eval-credential-fixture";
const runId = "run-credential-fixture";
const tenantId = "tenant-credential-fixture";
const taskKey = "core.create-resource";
const graderId = "builtin.api-readiness";
const credentialReference = "fake-credential-ref-1";
const fakeSecret = "synthetic-fixture-bearer-token";
const fixtureTime = new Date("2026-01-01T00:01:00.000Z");

const digest = `sha256:${"b".repeat(64)}`;

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `${displayValue}:fixture-reference`,
    digest,
    source: "fixture-registry",
    owner: "fixture",
  };
}

const targetConfiguration: EvaluationTargetConfiguration = {
  api: pin("fake-api-v1"),
  documentation: pin("fake-api-docs-v1"),
  sdk: { packageName: "fake-api-client", version: pin("1.0.0") },
  task: { key: taskKey, definition: pin("create-resource-v1") },
  grader: { id: graderId, version: pin("builtin-grader-v1") },
  execution: {
    runtime: pin("go1.24"),
    timeoutMs: 120000,
    resourceLimits: { cpuCores: 1, memoryMb: 512, diskMb: 1024 },
    networkPolicy: {
      allowInternet: false,
      allowedHosts: ["fake-api.example.test"],
    },
  },
};

const taskDefinition: EvaluationTaskDefinition = {
  target: { key: taskKey, definition: pin("create-resource-v1") },
  instructionsTemplate: "Create a resource through the authenticated API",
  setupCommands: [],
  testCommands: ["POST /v1/resources"],
  expectedOutcomes: [
    {
      id: "resource-created",
      kind: "api_interaction",
      description: "An authenticated request creates a resource.",
      method: "POST",
      path: "/v1/resources",
      expectedStatusCode: 201,
    },
  ],
  fixturePaths: ["go.mod", "server.go", "server_test.go"],
  graderIds: [graderId],
};

const environmentManifest: EnvironmentManifest = {
  target: targetConfiguration,
  agentId: "codex",
  repository: { kind: "empty", workingDirectory: "/workspace" },
  task: {
    scenario: "Create a resource through the authenticated API",
    instructionsPath: "/workspace/TASK.md",
    setupCommands: [],
    testCommands: ["POST /v1/resources"],
  },
  nonSecretEnvironmentVariableNames: ["FAKE_API_BASE_URL"],
  cleanup: {
    destroyOn: ["success", "failure", "timeout", "cancellation", "retry"],
    artifactPaths: ["/workspace/server.go", "/workspace/server_test.go"],
  },
};

const credentialProvisioning: EvaluationCredentialProvisioning = {
  authMethod: "bearer_token",
  source: "mock",
  credentialRef: credentialReference,
  scope: { tenantId, evaluationId, runId },
  lifetime: {
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T00:15:00.000Z",
  },
  revocation: { revocable: true, revocationRef: "fake-revocation-ref-1" },
  audit: { auditId: "fake-audit-1" },
  injection: {
    kind: "outbound_header",
    host: "fake-api.example.test",
    header: "authorization",
    prefix: "Bearer ",
  },
};

const expectedScope = { tenantId, evaluationId, runId };
const injectedTokenKey = "outbound_header:fake-api.example.test:authorization";

interface CredentialedApiFixture {
  execution: InMemoryExecutionEnvironment;
  apiInteractions: EvaluationObservedEvidence["apiInteractions"];
  commandOutputs: string[];
}

function createCredentialedApi(): CredentialedApiFixture {
  const execution = new InMemoryExecutionEnvironment();
  const apiInteractions: EvaluationObservedEvidence["apiInteractions"] = [];
  const commandOutputs: string[] = [];

  execution.execOutcome = (command) => {
    const token = execution.secrets.get(injectedTokenKey);
    const accepted = command === "POST /v1/resources" && token === fakeSecret;
    const statusCode = accepted ? 201 : 401;
    apiInteractions.push({
      method: "POST",
      path: "/v1/resources",
      statusCode,
    });
    const stdout = accepted
      ? "resource created with status 201"
      : "unauthorized status 401";
    commandOutputs.push(stdout);
    return {
      exitCode: accepted ? 0 : 1,
      stdout,
      stderr: "",
      durationMs: 8,
    };
  };

  return { execution, apiInteractions, commandOutputs };
}

class FakeAuthenticatedAgentHarness implements AgentHarness {
  async run(input: AgentRunInput): Promise<AgentRunResult> {
    const test = await input.execution.exec(
      input.environment,
      "POST /v1/resources",
      {
        cwd: "/workspace",
        timeoutMs: input.timeoutMs,
      },
    );
    return {
      agentId: input.agentId,
      status: test.exitCode === 0 ? "completed" : "failed",
      exitCode: test.exitCode,
      stdout: test.stdout,
      stderr: test.stderr,
      durationMs: test.durationMs,
    };
  }
}

class FakeAuthenticatedResourceGrader implements Grader {
  async run(input: GraderInput): Promise<GraderResult> {
    const expectedOutcome = input.taskDefinition.expectedOutcomes[0];
    if (expectedOutcome.kind !== "api_interaction") {
      throw new Error("Credentialed expected outcome is not an API interaction");
    }
    const interaction = input.observedEvidence.apiInteractions.find(
      (item) =>
        item.method === expectedOutcome.method &&
        item.path === expectedOutcome.path &&
        item.statusCode === expectedOutcome.expectedStatusCode,
    );
    const passed = interaction !== undefined;

    return {
      graderId: input.configuration.grader.id,
      status: passed ? "pass" : "fail",
      expected: {
        outcomeId: expectedOutcome.id,
        statusCode: expectedOutcome.expectedStatusCode,
      },
      observed: interaction
        ? { path: interaction.path, statusCode: interaction.statusCode }
        : null,
      values: {
        interactionCount: input.observedEvidence.apiInteractions.length,
      },
      durationMs: 0,
      failureCategory: passed ? null : "api_dx",
      evidence: [
        {
          kind: expectedOutcome.kind,
          expected: {
            path: expectedOutcome.path,
            statusCode: expectedOutcome.expectedStatusCode,
          },
          observed: interaction
            ? { path: interaction.path, statusCode: interaction.statusCode }
            : null,
          artifacts: input.observedEvidence.artifacts,
        },
      ],
      explanation: passed
        ? expectedOutcome.description
        : "Credentialed request was not accepted",
    };
  }
}

describe("credentialed evaluation fixture with fake provider", () => {
  it("injects a scoped synthetic credential, uses it, grades the result, and revokes it", async () => {
    const { execution, apiInteractions, commandOutputs } =
      createCredentialedApi();
    const environment = await execution.create({
      evaluationId,
      runId,
      attempt: 1,
      allowInternet: false,
    });
    const provider = new FakeCredentialProvider({
      [credentialReference]: fakeSecret,
    });
    const preparedRun = mapEnvironmentManifestToAgentRun({
      manifest: environmentManifest,
      environment,
      execution,
      environmentVariables: {
        FAKE_API_BASE_URL: "https://fake-api.example.test",
      },
      credentialProvisionings: [credentialProvisioning],
      credentialScope: expectedScope,
      now: fixtureTime,
    });
    const credentialSession = await provisionAgentRunCredentials({
      preparedRun,
      environment,
      expectedScope,
      provider,
      injector: execution,
      now: fixtureTime,
    });

    try {
      const agentResult = await new FakeAuthenticatedAgentHarness().run(
        preparedRun.input,
      );
      const observedEvidence: EvaluationObservedEvidence = {
        repository: {
          snapshotDigest: "sha256:credentialed-fixture-repository",
        },
        runtime: { name: "go", version: "1.24" },
        dependencies: [],
        commands: [
          {
            command: "POST /v1/resources",
            exitCode: agentResult.exitCode ?? 1,
            durationMs: agentResult.durationMs,
          },
        ],
        sdkUsage: [],
        apiInteractions: [...apiInteractions],
        artifacts: [],
      };
      const graderInput = mapResolvedInputsToGraderInput({
        evaluationId,
        runId,
        configuration: environmentManifest.target,
        taskDefinition,
        observedEvidence,
        agentResult,
        environment,
        execution,
      });
      const graderResult = await new FakeAuthenticatedResourceGrader().run(
        graderInput,
      );
      const persistedEvidenceSurface = JSON.stringify({
        agentResult,
        observedEvidence,
        graderInput: { ...graderInput, execution: "execution-port" },
        graderResult,
      });

      expect(preparedRun.input.environmentVariables).toEqual({
        FAKE_API_BASE_URL: "https://fake-api.example.test",
      });
      expect(JSON.stringify(preparedRun.input)).not.toContain(fakeSecret);
      expect(JSON.stringify(preparedRun.input)).not.toContain(
        credentialReference,
      );
      expect(commandOutputs).toEqual([
        "resource created with status 201",
      ]);
      expect(observedEvidence.apiInteractions).toEqual([
        { method: "POST", path: "/v1/resources", statusCode: 201 },
      ]);
      expect(graderResult).toMatchObject({
        status: "pass",
        failureCategory: null,
      });
      expect(persistedEvidenceSurface).not.toContain(fakeSecret);
      expect(provider.provisionedCredentialRefs).toEqual([credentialReference]);
      expect(execution.secrets.has(injectedTokenKey)).toBe(true);
    } finally {
      await credentialSession.cleanup();
    }

    expect(execution.secrets.has(injectedTokenKey)).toBe(false);
    expect(provider.revokedCredentialRefs).toEqual([credentialReference]);
  });

  it("rejects expired and mismatched credentials before injecting them", async () => {
    const { execution } = createCredentialedApi();
    const environment = await execution.create({
      evaluationId,
      runId,
      attempt: 1,
    });
    const provider = new FakeCredentialProvider({
      [credentialReference]: fakeSecret,
    });
    const preparedRun = mapEnvironmentManifestToAgentRun({
      manifest: environmentManifest,
      environment,
      execution,
      credentialProvisionings: [credentialProvisioning],
      credentialScope: expectedScope,
      now: fixtureTime,
    });

    await expect(
      provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope: { ...expectedScope, runId: "other-run" },
        provider,
        injector: execution,
        now: fixtureTime,
      }),
    ).rejects.toMatchObject<Partial<CredentialProvisioningError>>({
      category: "credential_scope_mismatch",
    });

    await expect(
      provisionAgentRunCredentials({
        preparedRun,
        environment,
        expectedScope,
        provider,
        injector: execution,
        now: new Date("2026-01-01T00:15:00.000Z"),
      }),
    ).rejects.toMatchObject<Partial<CredentialProvisioningError>>({
      category: "credential_expired",
    });

    expect(execution.secrets.has(injectedTokenKey)).toBe(false);
    expect(provider.provisionedCredentialRefs).toEqual([]);
  });
});
