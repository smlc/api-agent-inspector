import { Effect, Layer, Logger, ManagedRuntime } from "effect";
import type { EvaluationConfigurationSnapshot } from "@api-agent-inspector/shared";
import { describe, expect, it, vi } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import type {
  EvaluationRunRepository,
  PersistedEvaluationRun,
} from "./evaluation_run_repository.js";

const tenantId = "00000000-0000-4000-8000-000000000001";

const configurationSnapshot = (
  apiVersion: string,
): EvaluationConfigurationSnapshot => ({
  apiId: "api_123456789012345",
  apiVersion,
  agentIds: ["codex"],
  areaIds: ["core"],
  taskKeys: ["core.create-resource"],
  sdk: { name: "sample-sdk", version: "1.0.0" },
  authentication: { method: "api_key" },
  sandbox: { url: "https://api.example.test" },
  webhook: null,
  scenario: null,
});

const message = (overrides: Record<string, unknown> = {}) =>
  ({
    evaluationId: "eval_123456789012345",
    tenantId,
    runId: "run_123456789012345",
    runInternalId: 101,
    attempt: 1,
    ...overrides,
  }) as {
    evaluationId: string;
    tenantId: string;
    runId: string;
    runInternalId: number;
    attempt: number;
  };

const persistedRun = (
  overrides: Partial<PersistedEvaluationRun> = {},
): PersistedEvaluationRun => ({
  runId: "run_123456789012345",
  evaluationId: "eval_123456789012345",
  runTenantId: tenantId,
  evaluationTenantId: tenantId,
  configurationSnapshot: configurationSnapshot("v1"),
  ...overrides,
});

const consumeMessages = Effect.fn("EvaluationRunConsumer.test.consume")(
  function* (messages: ReadonlyArray<unknown>) {
    const consumer = yield* EvaluationRunConsumer;
    return yield* consumer.consume(messages);
  },
);

const makeRuntime = (
  repository: EvaluationRunRepository,
  logger?: ReturnType<typeof Logger.make<unknown, void>>,
) =>
  ManagedRuntime.make(
    logger
      ? Layer.merge(
          EvaluationRunConsumer.layer(repository),
          Logger.layer([logger]),
        )
      : EvaluationRunConsumer.layer(repository),
  );

describe("EvaluationRunConsumer", () => {
  it("validates, loads persisted state, and logs only safe identifiers", async () => {
    const logs: unknown[] = [];
    const logger = Logger.make<unknown, void>(({ message: logMessage }) => {
      logs.push(logMessage);
    });
    const messages = [
      message(),
      message({
        evaluationId: "eval_223456789012345",
        runId: "run_223456789012345",
        runInternalId: 102,
        attempt: 2,
      }),
    ];
    const repository: EvaluationRunRepository = {
      loadByInternalIdAndTenant: vi.fn(
        async (runInternalId, requestedTenantId) =>
          persistedRun({
            runId:
              runInternalId === 101 ? messages[0].runId : messages[1].runId,
            evaluationId:
              runInternalId === 101
                ? messages[0].evaluationId
                : messages[1].evaluationId,
            runTenantId: requestedTenantId,
            evaluationTenantId: requestedTenantId,
            configurationSnapshot: {
              ...configurationSnapshot(runInternalId === 101 ? "v1" : "v2"),
            },
          }),
      ),
    };
    const runtime = makeRuntime(repository, logger);

    try {
      const loadedRuns = await runtime.runPromise(consumeMessages(messages));

      expect(
        loadedRuns.map(({ persistedRun: run }) => run.configurationSnapshot),
      ).toEqual([configurationSnapshot("v1"), configurationSnapshot("v2")]);
      expect(repository.loadByInternalIdAndTenant).toHaveBeenNthCalledWith(
        1,
        101,
        tenantId,
      );
      expect(repository.loadByInternalIdAndTenant).toHaveBeenNthCalledWith(
        2,
        102,
        tenantId,
      );
    } finally {
      await runtime.dispose();
    }

    expect(logs).toEqual([
      [
        "Consumed evaluation run queue message",
        {
          evaluationId: "eval_123456789012345",
          runId: "run_123456789012345",
          attempt: 1,
        },
      ],
      [
        "Consumed evaluation run queue message",
        {
          evaluationId: "eval_223456789012345",
          runId: "run_223456789012345",
          attempt: 2,
        },
      ],
    ]);
    expect(JSON.stringify(logs)).not.toContain("apiVersion");
  });

  it.each([
    ["non-object body", null],
    ["invalid evaluation ID", message({ evaluationId: "eval_short" })],
    ["invalid tenant ID", message({ tenantId: "not-a-uuid" })],
    ["invalid internal ID", message({ runInternalId: 1.5 })],
    ["invalid attempt", message({ attempt: 0 })],
    [
      "unexpected configuration field",
      message({ configurationSnapshot: { credentials: "secret" } }),
    ],
  ])("rejects %s before database access", async (_name, body) => {
    const repository: EvaluationRunRepository = {
      loadByInternalIdAndTenant: vi.fn(async () => persistedRun()),
    };
    const runtime = makeRuntime(repository);

    try {
      await expect(runtime.runPromise(consumeMessages([body]))).rejects.toThrow(
        "Invalid evaluation run queue message",
      );
    } finally {
      await runtime.dispose();
    }

    expect(repository.loadByInternalIdAndTenant).not.toHaveBeenCalled();
  });

  it("validates every message in a batch before querying persisted state", async () => {
    const repository: EvaluationRunRepository = {
      loadByInternalIdAndTenant: vi.fn(async () => persistedRun()),
    };
    const runtime = makeRuntime(repository);

    try {
      await expect(
        runtime.runPromise(
          consumeMessages([
            message(),
            message({ configurationSnapshot: { token: "secret" } }),
          ]),
        ),
      ).rejects.toThrow("Invalid evaluation run queue message");
    } finally {
      await runtime.dispose();
    }

    expect(repository.loadByInternalIdAndTenant).not.toHaveBeenCalled();
  });

  it.each([
    ["run ID", { runId: "run_223456789012345" }],
    ["evaluation ID", { evaluationId: "eval_223456789012345" }],
    ["run tenant", { runTenantId: "00000000-0000-4000-8000-000000000002" }],
    [
      "evaluation tenant",
      { evaluationTenantId: "00000000-0000-4000-8000-000000000002" },
    ],
  ])("rejects a persisted %s mismatch", async (_name, mismatch) => {
    const repository: EvaluationRunRepository = {
      loadByInternalIdAndTenant: vi.fn(async () => persistedRun(mismatch)),
    };
    const runtime = makeRuntime(repository);

    try {
      await expect(
        runtime.runPromise(consumeMessages([message()])),
      ).rejects.toThrow(
        "Evaluation run queue message does not match persisted state",
      );
    } finally {
      await runtime.dispose();
    }
  });

  it("rejects a run that cannot be found for the supplied tenant", async () => {
    const repository: EvaluationRunRepository = {
      loadByInternalIdAndTenant: vi.fn(async () => null),
    };
    const runtime = makeRuntime(repository);

    try {
      await expect(
        runtime.runPromise(consumeMessages([message()])),
      ).rejects.toThrow(
        "Evaluation run queue message does not match persisted state",
      );
    } finally {
      await runtime.dispose();
    }
  });

  it("preserves a safe database error code without exposing the original error", async () => {
    const repository: EvaluationRunRepository = {
      loadByInternalIdAndTenant: vi.fn(async () => {
        throw Object.assign(
          new Error("Database password must not be exposed"),
          { code: "28P01" },
        );
      }),
    };
    const runtime = makeRuntime(repository);

    try {
      const failure = await runtime
        .runPromise(consumeMessages([message()]))
        .then(
          () => null,
          (cause: unknown) => cause,
        );

      expect(failure).toBeInstanceOf(Error);
      if (failure instanceof Error) {
        expect(failure.message).toBe("Failed to load persisted evaluation run");
        expect(failure.cause).toEqual({ code: "28P01" });
        expect(JSON.stringify(failure.cause)).not.toContain(
          "Database password",
        );
      }
    } finally {
      await runtime.dispose();
    }
  });
});
