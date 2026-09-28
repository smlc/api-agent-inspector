import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { consumeEvaluationRuns } from "./main.js";

describe("evaluation run queue consumer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs the safe identifiers for every message in a batch", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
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

    consumeEvaluationRuns({
      messages: messages.map((body) => ({ body })),
    });

    expect(log).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenNthCalledWith(
      1,
      "Consumed evaluation run queue message",
      { evaluationId: "eval_01", runId: "run_01", attempt: 1 },
    );
    expect(log).toHaveBeenNthCalledWith(
      2,
      "Consumed evaluation run queue message",
      { evaluationId: "eval_02", runId: "run_02", attempt: 2 },
    );
  });

  it("is exported as the Cloudflare queue handler", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});

    worker.queue({ messages: [] });

    expect(log).not.toHaveBeenCalled();
  });
});
