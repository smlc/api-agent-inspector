import { describe, expect, it, vi } from "vitest";
import worker, { handleBatch, recoverRuns } from "./main.js";
import type { RunExecutor } from "./run/index.js";

const stubExecutor = (overrides: Partial<RunExecutor> = {}): RunExecutor => ({
  consume: async () => [],
  recover: async () => {},
  close: async () => {},
  ...overrides,
});

describe("evaluation worker handlers", () => {
  it("forwards every delivery body to the executor", async () => {
    const bodies: unknown[] = [{ payload: "first" }, null];
    const received: unknown[][] = [];
    const executor = stubExecutor({
      consume: async (messages) => {
        received.push([...messages]);
        return [];
      },
    });

    await handleBatch(executor, { messages: bodies.map((body) => ({ body })) });

    expect(received).toEqual([bodies]);
  });

  it("delegates recovery to the executor", async () => {
    const recover = vi.fn(async () => {});

    await recoverRuns(stubExecutor({ recover }));

    expect(recover).toHaveBeenCalledOnce();
  });

  it("is exported as the Cloudflare queue handler", () => {
    expect(worker.queue).toBeTypeOf("function");
    expect(worker.scheduled).toBeTypeOf("function");
  });
});
