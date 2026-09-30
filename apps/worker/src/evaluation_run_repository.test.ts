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

import { PostgresEvaluationRunRepository } from "./adapters/neon/postgres_evaluation_run_repository.js";

describe("PostgresEvaluationRunRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    postgres.Client.mockImplementation(function () {
      return postgres.client;
    });
    postgres.client.connect.mockResolvedValue(undefined);
    postgres.client.end.mockResolvedValue(undefined);
  });

  it("loads the run by tenant and internal ID with the parent's configuration snapshot", async () => {
    const configurationSnapshot = {
      apiVersion: "v1",
      authentication: { token: "persisted-secret" },
    };
    postgres.client.query.mockResolvedValue({
      rows: [
        {
          runId: "run_123456789012345",
          evaluationId: "eval_123456789012345",
          runTenantId: "00000000-0000-4000-8000-000000000001",
          evaluationTenantId: "00000000-0000-4000-8000-000000000001",
          configurationSnapshot,
        },
      ],
    });
    const repository = new PostgresEvaluationRunRepository(
      "postgres://user:password@localhost/database",
    );

    await expect(
      repository.loadByInternalIdAndTenant(
        101,
        "00000000-0000-4000-8000-000000000001",
      ),
    ).resolves.toEqual({
      runId: "run_123456789012345",
      evaluationId: "eval_123456789012345",
      runTenantId: "00000000-0000-4000-8000-000000000001",
      evaluationTenantId: "00000000-0000-4000-8000-000000000001",
      configurationSnapshot,
    });

    expect(postgres.client.connect).toHaveBeenCalledOnce();
    const [query, parameters] = postgres.client.query.mock.calls[0];
    expect(query).toMatch(/WHERE run\.id = \$1\s+AND run\.tenant_id = \$2/);
    expect(query).toContain(
      'evaluation.configuration_snapshot AS "configurationSnapshot"',
    );
    expect(parameters).toEqual([101, "00000000-0000-4000-8000-000000000001"]);

    await repository.close();
    expect(postgres.client.end).toHaveBeenCalledOnce();
  });

  it("returns null when no run exists for the tenant and internal ID", async () => {
    postgres.client.query.mockResolvedValue({ rows: [] });
    const repository = new PostgresEvaluationRunRepository(
      "postgres://user:password@localhost/database",
    );

    await expect(
      repository.loadByInternalIdAndTenant(
        101,
        "00000000-0000-4000-8000-000000000001",
      ),
    ).resolves.toBeNull();

    await repository.close();
  });
});
