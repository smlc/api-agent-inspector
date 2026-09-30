import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import { Layer, Logger, ManagedRuntime } from "effect";
import { describe, expect, it } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import worker, { handleBatch } from "./main.js";

describe("evaluation run queue consumer", () => {
  it("logs the safe identifiers for every message in a batch", async () => {
    const logs: unknown[] = [];
    const logger = Logger.make<unknown, void>(({ message }) => {
      logs.push(message);
    });
    const messages = [
      {
        evaluationId: "eval_01",
        tenantId: "tenant-secret",
        runId: "run_01",
        runInternalId: 101,
        attempt: 1,
      },
      {
        evaluationId: "eval_02",
        tenantId: "tenant-secret",
        runId: "run_02",
        runInternalId: 102,
        attempt: 2,
      },
    ] satisfies EvaluationRunQueueMessage[];

    const runtime = ManagedRuntime.make(
      Layer.merge(
        EvaluationRunConsumer.layer,
        Logger.layer([logger]),
      ),
    );

    try {
      await runtime.runPromise(
        handleBatch({
          messages: messages.map((body) => ({ body })),
        }),
      );
    } finally {
      await runtime.dispose();
    }

    expect(logs).toEqual([
      [
        "Consumed evaluation run queue message",
        { evaluationId: "eval_01", runId: "run_01", attempt: 1 },
      ],
      [
        "Consumed evaluation run queue message",
        { evaluationId: "eval_02", runId: "run_02", attempt: 2 },
      ],
    ]);
  });

  it("is exported as the Cloudflare queue handler", () => {
    expect(worker.queue).toBeTypeOf("function");
  });
});
