import { Effect, Layer, ManagedRuntime } from "effect";
import { describe, expect, it } from "vitest";
import { EvaluationRunConsumer } from "./evaluation_run_consumer.js";
import worker, { handleBatch } from "./main.js";

describe("evaluation worker queue handler", () => {
  it("forwards every delivery body to the consumer", async () => {
    const bodies: unknown[] = [{ payload: "first" }, null];
    const received: unknown[][] = [];
    const runtime = ManagedRuntime.make(
      Layer.succeed(
        EvaluationRunConsumer,
        EvaluationRunConsumer.of({
          consume: (messages) =>
            Effect.sync(() => {
              received.push([...messages]);
              return [];
            }),
        }),
      ),
    );

    try {
      await runtime.runPromise(
        handleBatch({ messages: bodies.map((body) => ({ body })) }),
      );
    } finally {
      await runtime.dispose();
    }

    expect(received).toEqual([bodies]);
  });

  it("is exported as the Cloudflare queue handler", () => {
    expect(worker.queue).toBeTypeOf("function");
  });
});
