import { describe, expect, it } from "vitest";
import worker from "../src/index.js";

const env = { DISPATCH_SERVICE_TOKEN: "test-dispatch-token" };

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

const validPayload = {
  evaluationId: "ev_ZsIylPM6qgM",
  runs: [{ runId: "run_ZsIylPM6qgM", attempt: 1 }],
};

describe("dispatch worker", () => {
  it("identifies itself on GET /", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/"),
      env,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      worker: "api-agent-inspector-dispatch-worker",
    });
  });

  it("rejects unknown paths", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/other"),
      env,
    );

    expect(response.status).toBe(404);
  });

  it("rejects methods other than POST on the dispatch route", async () => {
    const response = await worker.fetch(
      new Request("https://dispatch.example/internal/dispatch"),
      env,
    );

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
  });

  it("rejects requests without an authorization header", async () => {
    const response = await worker.fetch(dispatchRequest(validPayload), env);

    expect(response.status).toBe(401);
  });

  it("rejects requests with a wrong service token", async () => {
    const response = await worker.fetch(
      dispatchRequest(validPayload, { authorization: "Bearer wrong-token" }),
      env,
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
      env,
    );

    expect(response.status).toBe(400);
  });

  it.each([
    ["missing evaluationId", { runs: [{ runId: "run_x", attempt: 1 }] }],
    [
      "empty evaluationId",
      { evaluationId: "", runs: [{ runId: "run_x", attempt: 1 }] },
    ],
    ["missing runs", { evaluationId: "ev_x" }],
    ["empty runs", { evaluationId: "ev_x", runs: [] }],
    ["missing runId", { evaluationId: "ev_x", runs: [{ attempt: 1 }] }],
    [
      "zero attempt",
      { evaluationId: "ev_x", runs: [{ runId: "run_x", attempt: 0 }] },
    ],
    [
      "non-integer attempt",
      { evaluationId: "ev_x", runs: [{ runId: "run_x", attempt: 1.5 }] },
    ],
    ["non-object run", { evaluationId: "ev_x", runs: ["run_x"] }],
    ["array body", [validPayload]],
  ])("rejects a dispatch request with %s", async (_label, payload) => {
    const response = await worker.fetch(
      dispatchRequest(payload, { authorization: "Bearer test-dispatch-token" }),
      env,
    );

    expect(response.status).toBe(400);
  });

  it("accepts a valid dispatch request and returns 202", async () => {
    const response = await worker.fetch(
      dispatchRequest(
        {
          evaluationId: "ev_ZsIylPM6qgM",
          runs: [
            { runId: "run_a", attempt: 1 },
            { runId: "run_b", attempt: 1 },
          ],
        },
        { authorization: "Bearer test-dispatch-token" },
      ),
      env,
    );

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      accepted: true,
      evaluationId: "ev_ZsIylPM6qgM",
      runCount: 2,
    });
  });
});
