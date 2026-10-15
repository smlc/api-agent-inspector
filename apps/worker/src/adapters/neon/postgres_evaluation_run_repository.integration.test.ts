import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PostgresEvaluationRunRepository } from "./postgres_evaluation_run_repository.js";
import { validConfigurationSnapshot } from "../../testing/valid_configuration_snapshot.js";

const connectionString = process.env.TEST_DATABASE_URL ?? "";
const runIntegrationTest = describe.skipIf(connectionString.length === 0);

runIntegrationTest("PostgresEvaluationRunRepository concurrency", () => {
  const tenantId = crypto.randomUUID();
  const userEmail = `claim-test-${crypto.randomUUID()}@example.test`;
  const apiPublicId = `api_${crypto.randomUUID().replaceAll("-", "").slice(0, 15)}`;
  const evaluationPublicId = `eval_${crypto
    .randomUUID()
    .replaceAll("-", "")
    .slice(0, 15)}`;
  const runPublicId = `run_${crypto.randomUUID().replaceAll("-", "").slice(0, 15)}`;
  let admin: Client;
  let apiId: number;
  let evaluationId: number;
  let runId: number;

  beforeAll(async () => {
    admin = new Client({ connectionString });
    await admin.connect();

    await admin.query(
      `INSERT INTO tenants (id, name, created_at, updated_at) VALUES ($1, 'Claim Test Tenant', clock_timestamp(), clock_timestamp())`,
      [tenantId],
    );
    await admin.query(
      `
        INSERT INTO users (full_name, email, password, tenant_id, created_at, updated_at)
        VALUES ('Claim Test', $1, 'not-used', $2, clock_timestamp(), clock_timestamp())
        RETURNING id
      `,
      [userEmail, tenantId],
    );
  });

  afterAll(async () => {
    await admin?.query("DELETE FROM tenants WHERE id = $1", [tenantId]);
    await admin?.end();
  });

  it("allows only one concurrent claimant to execute a queued run", async () => {
    const insertedUser = await admin.query<{ id: number }>(
      "SELECT id FROM users WHERE email = $1",
      [userEmail],
    );
    const userId = insertedUser.rows[0].id;
    const api = await admin.query<{ id: number }>(
      `
        INSERT INTO apis (public_id, name, description, docs_url, tenant_id, created_at, updated_at)
        VALUES ($1, 'Claim Test API', 'test', 'https://example.test/docs', $2, clock_timestamp(), clock_timestamp())
        RETURNING id
      `,
      [apiPublicId, tenantId],
    );
    apiId = api.rows[0].id;
    const evaluation = await admin.query<{ id: number }>(
      `
        INSERT INTO evaluations (
          public_id, api_id, created_by_user_id, status, configuration_snapshot,
          run_count, tenant_id, created_at, updated_at
        )
        VALUES ($1, $2, $3, 'queued', $4::json, 1, $5, clock_timestamp(), clock_timestamp())
        RETURNING id
      `,
      [
        evaluationPublicId,
        apiId,
        userId,
        JSON.stringify({
          ...validConfigurationSnapshot,
          apiId: apiPublicId,
        }),
        tenantId,
      ],
    );
    evaluationId = evaluation.rows[0].id;
    const run = await admin.query<{ id: number }>(
      `
        INSERT INTO evaluation_runs (
          public_id, evaluation_id, agent_id, task_key, status,
          fencing_token, tenant_id, created_at, updated_at
        )
        VALUES ($1, $2, 'codex', 'core.create-resource', 'queued', 0, $3, clock_timestamp(), clock_timestamp())
        RETURNING id
      `,
      [runPublicId, evaluationId, tenantId],
    );
    runId = run.rows[0].id;
    await admin.query(
      `
        INSERT INTO evaluation_run_status_history (
          evaluation_run_id, status, ended_at, duration_ms, tenant_id, created_at, updated_at
        )
        VALUES ($1, 'queued', NULL, NULL, $2, clock_timestamp(), clock_timestamp())
      `,
      [runId, tenantId],
    );

    const message = {
      evaluationId: evaluationPublicId,
      tenantId,
      runId: runPublicId,
      runInternalId: runId,
      attempt: 1,
    };
    const first = new PostgresEvaluationRunRepository(connectionString);
    const second = new PostgresEvaluationRunRepository(connectionString);

    try {
      const outcomes = await Promise.all([
        first.claim(message, 120),
        second.claim(message, 120),
      ]);
      expect(outcomes.map((outcome) => outcome.kind).sort()).toEqual([
        "already_active",
        "claimed",
      ]);
      const attempts = await admin.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM evaluation_run_attempts WHERE evaluation_run_id = $1",
        [runId],
      );
      expect(attempts.rows[0].count).toBe("1");
    } finally {
      await first.close();
      await second.close();
    }
  });

  it("reports an unknown run instead of throwing when persisted state is gone", async () => {
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const outcome = await repository.claim(
        {
          evaluationId: evaluationPublicId,
          tenantId,
          runId: `run_${"0".repeat(15)}`,
          runInternalId: runId,
          attempt: 1,
        },
        120,
      );

      expect(outcome.kind).toBe("unknown_run");
    } finally {
      await repository.close();
    }
  });

  it("reports an out-of-range attempt instead of throwing on an attempt gap", async () => {
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const outcome = await repository.claim(
        {
          evaluationId: evaluationPublicId,
          tenantId,
          runId: runPublicId,
          runInternalId: runId,
          attempt: 9,
        },
        120,
      );

      expect(outcome.kind).toBe("attempt_out_of_range");
    } finally {
      await repository.close();
    }
  });

  it("quarantines unparseable retry payloads without aborting the batch", async () => {
    const recoveryRepository = new PostgresEvaluationRunRepository(
      connectionString,
    );
    const goodOutboxId = await seedRetryOutboxRow(admin, {
      evaluationDbId: evaluationId,
      runDbId: runId,
      attempt: 2,
      tenantUuid: tenantId,
      payload: {
        evaluationId: evaluationPublicId,
        tenantId,
        runId: runPublicId,
        runInternalId: runId,
        attempt: 2,
      },
    });
    const badOutboxId = await seedRetryOutboxRow(admin, {
      evaluationDbId: evaluationId,
      runDbId: runId,
      attempt: 3,
      tenantUuid: tenantId,
      payload: { nonsense: true },
    });

    try {
      const claimed = await recoveryRepository.claimPendingRetryDispatches(
        50,
        60,
      );

      expect(claimed.pending.map((entry) => entry.outboxId)).toEqual([
        goodOutboxId,
      ]);
      expect(claimed.quarantinedOutboxIds).toEqual([badOutboxId]);
    } finally {
      await recoveryRepository.close();
    }
  });

  it("persists a completed attempt result and transitions the run to a terminal status", async () => {
    const completionRunPublicId = `run_${crypto
      .randomUUID()
      .replaceAll("-", "")
      .slice(0, 15)}`;
    const completionRun = await admin.query<{ id: number }>(
      `
        INSERT INTO evaluation_runs (
          public_id, evaluation_id, agent_id, task_key, status,
          fencing_token, tenant_id, created_at, updated_at
        )
        VALUES ($1, $2, 'codex', 'sdk.install-and-use', 'queued', 0, $3, clock_timestamp(), clock_timestamp())
        RETURNING id
      `,
      [completionRunPublicId, evaluationId, tenantId],
    );
    const completionRunId = completionRun.rows[0].id;
    await admin.query(
      `
        INSERT INTO evaluation_run_status_history (
          evaluation_run_id, status, ended_at, duration_ms, tenant_id, created_at, updated_at
        )
        VALUES ($1, 'queued', NULL, NULL, $2, clock_timestamp(), clock_timestamp())
      `,
      [completionRunId, tenantId],
    );

    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await repository.claim(
        {
          evaluationId: evaluationPublicId,
          tenantId,
          runId: completionRunPublicId,
          runInternalId: completionRunId,
          attempt: 1,
        },
        120,
      );
      expect(claim.kind).toBe("claimed");
      if (claim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${claim.kind}`);
      }

      const persisted = await repository.completeAttempt(claim.claim, {
        outcome: "completed",
        reason: null,
        failureCategory: null,
        graderId: "builtin.api-readiness",
        graderStatus: "pass",
        graderExplanation: "hello world command completed in the sandbox",
        durationMs: 12,
        evidence: [
          {
            kind: "agent_run",
            expected: { exitCode: 0 },
            observed: { exitCode: 0, stdout: "hello world\n" },
            artifacts: [],
          },
        ],
        observedEvidence: null,
      });

      expect(persisted).toBe(true);

      const storedResult = await admin.query<{ outcome: string }>(
        "SELECT outcome FROM evaluation_run_results WHERE evaluation_run_attempt_id = $1",
        [claim.claim.attemptId],
      );
      expect(storedResult.rows).toEqual([{ outcome: "completed" }]);

      const storedRun = await admin.query<{ status: string }>(
        "SELECT status FROM evaluation_runs WHERE id = $1",
        [completionRunId],
      );
      expect(storedRun.rows).toEqual([{ status: "completed" }]);
    } finally {
      await repository.close();
    }
  });

  it("reports an invalid snapshot instead of claiming when persisted state cannot be interpreted", async () => {
    await admin.query(
      "UPDATE evaluations SET configuration_snapshot = $1::json WHERE id = $2",
      [
        JSON.stringify({
          apiId: apiPublicId,
          apiVersion: "v1",
          agentIds: ["codex"],
          areaIds: ["core"],
          taskKeys: ["core.create-resource"],
          sdk: { name: "sample-sdk", version: "1.0.0" },
          authentication: { method: "api_key" },
          sandbox: { url: "https://api.example.test" },
          webhook: null,
          scenario: null,
        }),
        evaluationId,
      ],
    );
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const outcome = await repository.claim(
        {
          evaluationId: evaluationPublicId,
          tenantId,
          runId: runPublicId,
          runInternalId: runId,
          attempt: 1,
        },
        120,
      );

      expect(outcome.kind).toBe("invalid_snapshot");
    } finally {
      await repository.close();
    }
  });
});

const seedRetryOutboxRow = async (
  admin: Client,
  params: {
    evaluationDbId: number;
    runDbId: number;
    attempt: number;
    tenantUuid: string;
    payload: unknown;
  },
) => {
  const inserted = await admin.query<{ id: number }>(
    `
      INSERT INTO evaluation_outbox (
        evaluation_id, run_id, event_type, attempt, payload,
        tenant_id, created_at, updated_at
      )
      VALUES ($1, $2, 'evaluation.run.retry_queued', $3, $4::json, $5, clock_timestamp(), clock_timestamp())
      RETURNING id
    `,
    [
      params.evaluationDbId,
      params.runDbId,
      params.attempt,
      JSON.stringify(params.payload),
      params.tenantUuid,
    ],
  );

  return inserted.rows[0].id;
};
