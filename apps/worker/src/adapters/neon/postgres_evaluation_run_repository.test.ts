import { beforeEach, describe, expect, it, vi } from "vitest";

const postgres = vi.hoisted(() => ({
  Client: vi.fn(),
  client: {
    connect: vi.fn(),
    query: vi.fn(),
    end: vi.fn(),
  },
}));

vi.mock("pg", () => ({ Client: postgres.Client }));

import { PostgresEvaluationRunRepository } from "./postgres_evaluation_run_repository.js";
import { validConfigurationSnapshot } from "../../testing/valid_configuration_snapshot.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const message = {
  evaluationId: "eval_123456789012345",
  tenantId,
  runId: "run_123456789012345",
  runInternalId: 101,
  attempt: 1,
};

describe("PostgresEvaluationRunRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    postgres.Client.mockImplementation(function () {
      return postgres.client;
    });
    postgres.client.connect.mockResolvedValue(undefined);
    postgres.client.end.mockResolvedValue(undefined);
  });

  it("claims a queued run in one transaction and returns its fencing token", async () => {
    postgres.client.query.mockResolvedValue({ rows: [], rowCount: 1 });
    postgres.client.query
      .mockResolvedValueOnce({ command: "BEGIN", rowCount: null })
      .mockResolvedValueOnce({
        rows: [
          {
            runId: message.runId,
            evaluationId: message.evaluationId,
            runInternalId: message.runInternalId,
            runTenantId: tenantId,
            evaluationTenantId: tenantId,
            agentId: "codex",
            taskKey: "core.create-resource",
            status: "queued",
            fencingToken: "0",
            configurationSnapshot: validConfigurationSnapshot,
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 1 }] })
      .mockResolvedValueOnce({ rows: [{ fencingToken: "1" }] })
      .mockResolvedValueOnce({
        rows: [{ leaseExpiresAt: new Date("2026-10-01T00:02:00.000Z") }],
      })
      .mockResolvedValueOnce({ rows: [{ id: 1, status: "queued" }] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 501 }] })
      .mockResolvedValueOnce({ rows: [{ status: "claimed" }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, status: "queued" }] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ command: "COMMIT", rowCount: null });

    const repository = new PostgresEvaluationRunRepository(
      "postgres://user:password@localhost/database",
    );
    const outcome = await repository.claim(message, 120);

    expect(outcome.kind).toBe("claimed");
    if (outcome.kind === "claimed") {
      expect(outcome.claim.attemptId).toBe(1);
      expect(outcome.claim.fencingToken).toBe("1");
      expect(outcome.claim.persistedRun.configurationSnapshot).toEqual(
        validConfigurationSnapshot,
      );
    }
    expect(postgres.client.query.mock.calls[0][0]).toBe("BEGIN");
    expect(postgres.client.query.mock.calls.at(-1)?.[0]).toBe("COMMIT");

    await repository.close();
    expect(postgres.client.end).toHaveBeenCalledOnce();
  });

  it("rejects a claim when the persisted configuration snapshot fails validation", async () => {
    postgres.client.query.mockResolvedValue({ rows: [], rowCount: 1 });
    postgres.client.query
      .mockResolvedValueOnce({ command: "BEGIN", rowCount: null })
      .mockResolvedValueOnce({
        rows: [
          {
            runId: message.runId,
            evaluationId: message.evaluationId,
            runInternalId: message.runInternalId,
            runTenantId: tenantId,
            evaluationTenantId: tenantId,
            status: "queued",
            fencingToken: "0",
            configurationSnapshot: {
              apiId: message.evaluationId,
              apiVersion: "v1",
              agentIds: ["codex"],
              areaIds: ["core"],
              taskKeys: ["core.create-resource"],
              sdk: { name: "sample-sdk", version: "1.0.0" },
              authentication: { method: "api_key" },
              sandbox: { url: "https://api.example.test" },
              webhook: null,
              scenario: null,
            },
          },
        ],
      })
      .mockResolvedValueOnce({ command: "COMMIT", rowCount: null });

    const repository = new PostgresEvaluationRunRepository(
      "postgres://user:password@localhost/database",
    );
    const outcome = await repository.claim(message, 120);

    expect(outcome.kind).toBe("invalid_snapshot");
    expect(postgres.client.query.mock.calls.at(-1)?.[0]).toBe("COMMIT");

    await repository.close();
  });
});
