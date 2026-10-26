import { describe, expect, it, vi } from "vitest";
import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import worker from "../src/index.js";
import type { Env } from "../src/index.js";
import type { QueueMessageRequest } from "../src/queue_publisher.js";

type SendBatch = (messages: Iterable<QueueMessageRequest>) => Promise<unknown>;

const makeEnv = (sendBatch: SendBatch = async () => undefined): Env => ({
  DISPATCH_SERVICE_TOKEN: "test-dispatch-token",
  EVALUATION_RUNS_QUEUE: {
    sendBatch,
  } as unknown as Queue<EvaluationRunQueueMessage>,
});

const dispatchRequest = (
  body: unknown,
  init: { authorization?: string; method?: string; path?: string } = {},
) =>
  new Request(`https://dispatch.example${init.path ?? "/internal/dispatch"}`, {
    method: init.method ?? "POST",
    headers: {
      "content-type": "application/json",
      ...(init.authorization === undefined
        ? {}
        : { authorization: init.authorization }),
    },
    body: init.method === "GET" ? undefined : JSON.stringify(body),
  });

const tenantId = "9b3b41a3-7859-4ea4-9c69-7e53bd1c3810";

const validPayload = {
  evaluationId: "ev_ZsIylPM6qgM",
  tenantId,
  runs: [{ runId: "run_ZsIylPM6qgM", runInternalId: 123, attempt: 1 }],
};

describe("dispatch worker", () => {
  it("identifies itself on GET /", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/"),
      makeEnv(),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      worker: "api-agent-inspector-dispatch-worker",
    });
  });

  it("rejects unknown paths", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/other"),
      makeEnv(),
    );

    expect(response.status).toBe(404);
  });

  it("rejects methods other than POST on the dispatch route", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/internal/dispatch"),
      makeEnv(),
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  it("rejects requests without an authorization header", async () => {
    const response = await worker.fetch(
      dispatchRequest(validPayload),
      makeEnv(),
    );

    expect(response.status).toBe(401);
  });

  it("rejects requests with a wrong service token", async () => {
    const response = await worker.fetch(
      dispatchRequest(validPayload, { authorization: "Bearer wrong-token" }),
      makeEnv(),
    );

    expect(response.status).toBe(401);
  });

  it("rejects invalid json bodies", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/internal/dispatch", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer test-dispatch-token",
        },
        body: "not json",
      }),
      makeEnv(),
    );

    expect(response.status).toBe(400);
  });

  it.each([
    ["missing evaluationId", { runs: [{ runId: "run_x", attempt: 1 }] }],
    [
      "empty evaluationId",
      { evaluationId: "", runs: [{ runId: "run_x", attempt: 1 }] },
    ],
    [
      "missing tenantId",
      {
        evaluationId: "ev_x",
        runs: [{ runId: "run_x", runInternalId: 1, attempt: 1 }],
      },
    ],
    [
      "empty tenantId",
      {
        evaluationId: "ev_x",
        tenantId: "",
        runs: [{ runId: "run_x", runInternalId: 1, attempt: 1 }],
      },
    ],
    [
      "invalid tenantId",
      {
        evaluationId: "ev_x",
        tenantId: "tenant-x",
        runs: [{ runId: "run_x", runInternalId: 1, attempt: 1 }],
      },
    ],
    ["missing runs", { evaluationId: "ev_x", tenantId }],
    ["empty runs", { evaluationId: "ev_x", tenantId, runs: [] }],
    [
      "missing runId",
      {
        evaluationId: "ev_x",
        tenantId,
        runs: [{ runInternalId: 1, attempt: 1 }],
      },
    ],
    [
      "missing runInternalId",
      {
        evaluationId: "ev_x",
        tenantId,
        runs: [{ runId: "run_x", attempt: 1 }],
      },
    ],
    [
      "zero runInternalId",
      {
        evaluationId: "ev_x",
        tenantId,
        runs: [{ runId: "run_x", runInternalId: 0, attempt: 1 }],
      },
    ],
    [
      "non-integer runInternalId",
      {
        evaluationId: "ev_x",
        tenantId,
        runs: [{ runId: "run_x", runInternalId: 1.5, attempt: 1 }],
      },
    ],
    [
      "zero attempt",
      {
        evaluationId: "ev_x",
        tenantId,
        runs: [{ runId: "run_x", runInternalId: 1, attempt: 0 }],
      },
    ],
    [
      "non-integer attempt",
      {
        evaluationId: "ev_x",
        tenantId,
        runs: [{ runId: "run_x", runInternalId: 1, attempt: 1.5 }],
      },
    ],
    ["non-object run", { evaluationId: "ev_x", tenantId, runs: ["run_x"] }],
    ["array body", [validPayload]],
  ])("rejects a dispatch request with %s", async (_label, payload) => {
    const response = await worker.fetch(
      dispatchRequest(payload, { authorization: "Bearer test-dispatch-token" }),
      makeEnv(),
    );

    expect(response.status).toBe(400);
  });

  it("publishes one message per run and returns 202", async () => {
    const batches: QueueMessageRequest[][] = [];
    const response = await worker.fetch(
      dispatchRequest(
        {
          evaluationId: "ev_ZsIylPM6qgM",
          tenantId,
          runs: [
            { runId: "run_a", runInternalId: 101, attempt: 1 },
            { runId: "run_b", runInternalId: 102, attempt: 1 },
          ],
        },
        { authorization: "Bearer test-dispatch-token" },
      ),
      makeEnv(async (messages) => {
        batches.push(Array.from(messages));
      }),
    );

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      accepted: true,
      evaluationId: "ev_ZsIylPM6qgM",
      runCount: 2,
    });
    expect(batches.flat()).toEqual([
      {
        body: {
          evaluationId: "ev_ZsIylPM6qgM",
          tenantId,
          runId: "run_a",
          runInternalId: 101,
          attempt: 1,
        },
      },
      {
        body: {
          evaluationId: "ev_ZsIylPM6qgM",
          tenantId,
          runId: "run_b",
          runInternalId: 102,
          attempt: 1,
        },
      },
    ]);
  });

  it("sends runs in batches of at most 100 messages", async () => {
    const batches: QueueMessageRequest[][] = [];
    const runs = Array.from({ length: 201 }, (_, index) => ({
      runId: `run_${index}`,
      runInternalId: index + 1,
      attempt: 1,
    }));
    const response = await worker.fetch(
      dispatchRequest(
        { evaluationId: "ev_batch", tenantId, runs },
        { authorization: "Bearer test-dispatch-token" },
      ),
      makeEnv(async (messages) => {
        batches.push(Array.from(messages));
      }),
    );

    expect(response.status).toBe(202);
    expect(batches.map((batch) => batch.length)).toEqual([100, 100, 1]);
    expect(batches.flat()).toHaveLength(201);
  });

  it("waits for Queue acceptance before returning 202", async () => {
    let resolveBatchStarted!: () => void;
    const batchStarted = new Promise<void>((resolve) => {
      resolveBatchStarted = resolve;
    });
    let acceptBatch!: () => void;
    const batchAcceptance = new Promise<void>((resolve) => {
      acceptBatch = resolve;
    });
    const responsePromise = worker.fetch(
      dispatchRequest(validPayload, {
        authorization: "Bearer test-dispatch-token",
      }),
      makeEnv(async () => {
        resolveBatchStarted();
        await batchAcceptance;
      }),
    );

    await batchStarted;
    let responseFinished = false;
    void responsePromise.then(() => {
      responseFinished = true;
    });
    await Promise.resolve();

    expect(responseFinished).toBe(false);
    acceptBatch();
    expect((await responsePromise).status).toBe(202);
  });

  it("returns 500 when the Queue rejects a batch", async () => {
    const response = await worker.fetch(
      dispatchRequest(validPayload, {
        authorization: "Bearer test-dispatch-token",
      }),
      makeEnv(async () => {
        throw new Error("queue unavailable");
      }),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "failed to publish dispatch request",
    });
  });

  it("logs the dispatch steps under the evaluation id", async () => {
    const logs = captureLogs();

    try {
      const response = await worker.fetch(
        dispatchRequest(validPayload, {
          authorization: "Bearer test-dispatch-token",
        }),
        makeEnv(),
      );

      expect(response.status).toBe(202);
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      {
        message: "dispatch.received",
        evaluationId: "ev_ZsIylPM6qgM",
        runCount: 1,
      },
      {
        message: "dispatch.published",
        evaluationId: "ev_ZsIylPM6qgM",
        runCount: 1,
      },
    ]);
  });

  it("logs a failed publish under the evaluation id", async () => {
    const logs = captureLogs();

    try {
      const response = await worker.fetch(
        dispatchRequest(validPayload, {
          authorization: "Bearer test-dispatch-token",
        }),
        makeEnv(async () => {
          throw new Error("queue unavailable");
        }),
      );

      expect(response.status).toBe(500);
    } finally {
      logs.restore();
    }

    expect(logs.steps()).toEqual([
      {
        message: "dispatch.received",
        evaluationId: "ev_ZsIylPM6qgM",
        runCount: 1,
      },
      {
        message: "dispatch.publish_failed",
        evaluationId: "ev_ZsIylPM6qgM",
        runCount: 1,
      },
    ]);
  });
});

function captureLogs() {
  const lines: unknown[][] = [];
  const spies = [
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      lines.push(args);
    }),
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      lines.push(args);
    }),
  ];

  return {
    restore: () => spies.forEach((spy) => spy.mockRestore()),
    steps: () =>
      lines
        .map((args) => args.slice(1))
        .filter(
          (message) =>
            typeof message[0] === "string" &&
            message[0].startsWith("dispatch."),
        )
        .map(([message, fields]) => ({
          message,
          ...(fields as Record<string, unknown>),
        })),
  };
}
