import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  EvaluationRunAttemptOutcome,
  EvaluationRunAttemptResult,
  EvaluationRunFailureCategory,
} from "@api-agent-inspector/shared";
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

  it("tracks the evaluation aggregate through the run phases", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await repository.claim(
        {
          evaluationId: seed.evaluationPublicId,
          tenantId,
          runId: seed.runPublicId,
          runInternalId: seed.runId,
          attempt: 1,
        },
        120,
      );
      expect(claim.kind).toBe("claimed");
      if (claim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${claim.kind}`);
      }

      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "provisioning",
      );

      await repository.transitionRunPhase(claim.claim, "running");
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "running",
      );

      await repository.transitionRunPhase(claim.claim, "grading");
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "grading",
      );

      await repository.completeAttempt(
        claim.claim,
        attemptResult("completed", null),
      );
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "completed",
      );
      expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual([
        { status: "queued", ended: true },
        { status: "provisioning", ended: true },
        { status: "running", ended: true },
        { status: "grading", ended: true },
        { status: "completed", ended: false },
      ]);
    } finally {
      await repository.close();
    }
  });

  it("keeps the evaluation queued between a completed run and its queued sibling", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
      taskKeys: ["core.create-resource", "sdk.install-and-use"],
    });
    const [firstRun, secondRun] = seed.runs;
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const firstClaim = await repository.claim(
        {
          evaluationId: seed.evaluationPublicId,
          tenantId,
          runId: firstRun.runPublicId,
          runInternalId: firstRun.runId,
          attempt: 1,
        },
        120,
      );
      expect(firstClaim.kind).toBe("claimed");
      if (firstClaim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${firstClaim.kind}`);
      }

      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "provisioning",
      );

      await repository.completeAttempt(
        firstClaim.claim,
        attemptResult("completed", null),
      );
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "queued",
      );

      const secondClaim = await repository.claim(
        {
          evaluationId: seed.evaluationPublicId,
          tenantId,
          runId: secondRun.runPublicId,
          runInternalId: secondRun.runId,
          attempt: 1,
        },
        120,
      );
      expect(secondClaim.kind).toBe("claimed");
      if (secondClaim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${secondClaim.kind}`);
      }

      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "provisioning",
      );

      await repository.completeAttempt(
        secondClaim.claim,
        attemptResult("completed", null),
      );
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "completed",
      );
      expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual([
        { status: "queued", ended: true },
        { status: "provisioning", ended: true },
        { status: "queued", ended: true },
        { status: "provisioning", ended: true },
        { status: "completed", ended: false },
      ]);
    } finally {
      await repository.close();
    }
  });

  it("claims sibling runs of the same evaluation concurrently", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
      taskKeys: ["core.create-resource", "sdk.install-and-use"],
    });
    const [firstRun, secondRun] = seed.runs;
    const first = new PostgresEvaluationRunRepository(connectionString);
    const second = new PostgresEvaluationRunRepository(connectionString);

    try {
      const [firstClaim, secondClaim] = await Promise.all([
        first.claim(
          {
            evaluationId: seed.evaluationPublicId,
            tenantId,
            runId: firstRun.runPublicId,
            runInternalId: firstRun.runId,
            attempt: 1,
          },
          120,
        ),
        second.claim(
          {
            evaluationId: seed.evaluationPublicId,
            tenantId,
            runId: secondRun.runPublicId,
            runInternalId: secondRun.runId,
            attempt: 1,
          },
          120,
        ),
      ]);

      expect(firstClaim.kind).toBe("claimed");
      expect(secondClaim.kind).toBe("claimed");
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "provisioning",
      );
      expect(await readRunStatus(admin, firstRun.runId)).toBe("claimed");
      expect(await readRunStatus(admin, secondRun.runId)).toBe("claimed");
      expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual([
        { status: "queued", ended: true },
        { status: "provisioning", ended: false },
      ]);
    } finally {
      await first.close();
      await second.close();
    }
  });

  it.each([
    ["completed", null],
    ["failed", "agent"],
    ["timed_out", "infrastructure"],
    ["cancelled", "agent"],
  ] as const)(
    "persists a %s attempt result and closes the evaluation at that outcome",
    async (outcome, failureCategory) => {
      const seed = await seedQueuedRun(admin, {
        tenantId,
        apiId,
        apiPublicId,
        userEmail,
      });
      const repository = new PostgresEvaluationRunRepository(connectionString);

      try {
        const claim = await repository.claim(
          {
            evaluationId: seed.evaluationPublicId,
            tenantId,
            runId: seed.runPublicId,
            runInternalId: seed.runId,
            attempt: 1,
          },
          120,
        );
        expect(claim.kind).toBe("claimed");
        if (claim.kind !== "claimed") {
          throw new Error(`Expected a claimed run, received ${claim.kind}`);
        }

        const persisted = await repository.completeAttempt(
          claim.claim,
          attemptResult(outcome, failureCategory),
        );
        expect(persisted).toBe(true);

        const storedResult = await admin.query<{
          outcome: string;
          result: { outcome: string; failureCategory: string | null };
        }>(
          "SELECT outcome, result FROM evaluation_run_results WHERE evaluation_run_attempt_id = $1",
          [claim.claim.attemptId],
        );
        expect(storedResult.rows).toEqual([
          {
            outcome,
            result: expect.objectContaining({
              outcome,
              failureCategory,
            }),
          },
        ]);

        const storedAttempt = await admin.query<{
          status: string;
          failure_category: string | null;
        }>(
          "SELECT status, failure_category FROM evaluation_run_attempts WHERE id = $1",
          [claim.claim.attemptId],
        );
        expect(storedAttempt.rows).toEqual([
          { status: outcome, failure_category: failureCategory },
        ]);

        expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
          outcome,
        );
        expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual([
          { status: "queued", ended: true },
          { status: "provisioning", ended: true },
          { status: outcome, ended: false },
        ]);
      } finally {
        await repository.close();
      }
    },
  );

  it("ignores a duplicate completion without rewriting the result or history", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await repository.claim(
        {
          evaluationId: seed.evaluationPublicId,
          tenantId,
          runId: seed.runPublicId,
          runInternalId: seed.runId,
          attempt: 1,
        },
        120,
      );
      expect(claim.kind).toBe("claimed");
      if (claim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${claim.kind}`);
      }

      expect(
        await repository.completeAttempt(
          claim.claim,
          attemptResult("completed", null),
        ),
      ).toBe(true);
      expect(
        await repository.completeAttempt(
          claim.claim,
          attemptResult("failed", "agent"),
        ),
      ).toBe(false);

      const storedResults = await admin.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM evaluation_run_results WHERE evaluation_run_attempt_id = $1",
        [claim.claim.attemptId],
      );
      expect(storedResults.rows[0].count).toBe("1");
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "completed",
      );
      expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual([
        { status: "queued", ended: true },
        { status: "provisioning", ended: true },
        { status: "completed", ended: false },
      ]);
    } finally {
      await repository.close();
    }
  });

  it("rejects completion after the attempt lease expired", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await repository.claim(
        {
          evaluationId: seed.evaluationPublicId,
          tenantId,
          runId: seed.runPublicId,
          runInternalId: seed.runId,
          attempt: 1,
        },
        120,
      );
      expect(claim.kind).toBe("claimed");
      if (claim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${claim.kind}`);
      }

      await admin.query(
        "UPDATE evaluation_run_attempts SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
        [claim.claim.attemptId],
      );

      expect(
        await repository.completeAttempt(
          claim.claim,
          attemptResult("completed", null),
        ),
      ).toBe(false);

      const storedResults = await admin.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM evaluation_run_results WHERE evaluation_run_attempt_id = $1",
        [claim.claim.attemptId],
      );
      expect(storedResults.rows[0].count).toBe("0");
      expect(await readRunStatus(admin, seed.runId)).toBe("claimed");

      expect(
        await repository.recoverExpiredAttempts(100, 0),
      ).toBeGreaterThanOrEqual(1);

      const recoveredAttempt = await admin.query<{
        status: string;
        failure_category: string | null;
      }>(
        "SELECT status, failure_category FROM evaluation_run_attempts WHERE id = $1",
        [claim.claim.attemptId],
      );
      expect(recoveredAttempt.rows).toEqual([
        { status: "expired", failure_category: "lease_expired" },
      ]);
      expect(await readRunStatus(admin, seed.runId)).toBe("timed_out");
      expect(await readEvaluationStatus(admin, seed.evaluationId)).toBe(
        "timed_out",
      );
      expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual([
        { status: "queued", ended: true },
        { status: "provisioning", ended: true },
        { status: "timed_out", ended: false },
      ]);
    } finally {
      await repository.close();
    }
  });

  it("rejects completion from a stale fencing token", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await repository.claim(
        {
          evaluationId: seed.evaluationPublicId,
          tenantId,
          runId: seed.runPublicId,
          runInternalId: seed.runId,
          attempt: 1,
        },
        120,
      );
      expect(claim.kind).toBe("claimed");
      if (claim.kind !== "claimed") {
        throw new Error(`Expected a claimed run, received ${claim.kind}`);
      }

      await admin.query(
        "UPDATE evaluation_runs SET fencing_token = fencing_token + 1 WHERE id = $1",
        [seed.runId],
      );

      expect(
        await repository.completeAttempt(
          claim.claim,
          attemptResult("completed", null),
        ),
      ).toBe(false);

      const storedResults = await admin.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM evaluation_run_results WHERE evaluation_run_attempt_id = $1",
        [claim.claim.attemptId],
      );
      expect(storedResults.rows[0].count).toBe("0");
      expect(await readRunStatus(admin, seed.runId)).toBe("claimed");
    } finally {
      await repository.close();
    }
  });

  it("extends the lease of the current fenced attempt while it is active", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await claimSeededRun(repository, tenantId, seed);
      await admin.query(
        "UPDATE evaluation_run_attempts SET lease_expires_at = clock_timestamp() + interval '5 seconds' WHERE id = $1",
        [claim.attemptId],
      );
      const historyBefore = await readEvaluationHistory(
        admin,
        seed.evaluationId,
      );

      expect(await repository.renewLease(claim, 120)).toBe(true);
      expect(await readLeaseExtendedPastOneMinute(admin, claim.attemptId)).toBe(
        true,
      );
      expect(await readRunStatus(admin, seed.runId)).toBe("claimed");
      expect(await readEvaluationHistory(admin, seed.evaluationId)).toEqual(
        historyBefore,
      );
    } finally {
      await repository.close();
    }
  });

  it("rejects lease renewal after the attempt lease expired and leaves it expired", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await claimSeededRun(repository, tenantId, seed);
      await admin.query(
        "UPDATE evaluation_run_attempts SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
        [claim.attemptId],
      );

      expect(await repository.renewLease(claim, 120)).toBe(false);
      expect(await readLeaseExtendedPastOneMinute(admin, claim.attemptId)).toBe(
        false,
      );
      expect(await readRunStatus(admin, seed.runId)).toBe("claimed");
    } finally {
      await repository.close();
    }
  });

  it("rejects lease renewal after recovery reclaimed the expired attempt", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await claimSeededRun(repository, tenantId, seed);
      await admin.query(
        "UPDATE evaluation_run_attempts SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
        [claim.attemptId],
      );
      expect(
        await repository.recoverExpiredAttempts(100, 3),
      ).toBeGreaterThanOrEqual(1);

      expect(await repository.renewLease(claim, 120)).toBe(false);

      const recoveredAttempt = await admin.query<{
        status: string;
        lease_expires_at: Date | null;
      }>(
        "SELECT status, lease_expires_at FROM evaluation_run_attempts WHERE id = $1",
        [claim.attemptId],
      );
      expect(recoveredAttempt.rows).toEqual([
        { status: "expired", lease_expires_at: null },
      ]);
    } finally {
      await repository.close();
    }
  });

  it("rejects lease renewal from a stale fencing token without moving the lease", async () => {
    const seed = await seedQueuedRun(admin, {
      tenantId,
      apiId,
      apiPublicId,
      userEmail,
    });
    const repository = new PostgresEvaluationRunRepository(connectionString);

    try {
      const claim = await claimSeededRun(repository, tenantId, seed);
      const leaseBefore = await readLeaseExpiry(admin, claim.attemptId);

      await admin.query(
        "UPDATE evaluation_runs SET fencing_token = fencing_token + 1 WHERE id = $1",
        [seed.runId],
      );

      expect(await repository.renewLease(claim, 120)).toBe(false);
      expect(await readLeaseExpiry(admin, claim.attemptId)).toBe(leaseBefore);
    } finally {
      await repository.close();
    }
  });

  it.each([
    ["timed_out", "infrastructure"],
    ["cancelled", "infrastructure"],
  ] as const)(
    "rejects a late lease renewal after the attempt was persisted as %s",
    async (outcome, failureCategory) => {
      const seed = await seedQueuedRun(admin, {
        tenantId,
        apiId,
        apiPublicId,
        userEmail,
      });
      const repository = new PostgresEvaluationRunRepository(connectionString);

      try {
        const claim = await claimSeededRun(repository, tenantId, seed);
        expect(
          await repository.completeAttempt(
            claim,
            attemptResult(outcome, failureCategory),
          ),
        ).toBe(true);

        expect(await repository.renewLease(claim, 120)).toBe(false);

        const terminalAttempt = await admin.query<{
          status: string;
          lease_expires_at: Date | null;
        }>(
          "SELECT status, lease_expires_at FROM evaluation_run_attempts WHERE id = $1",
          [claim.attemptId],
        );
        expect(terminalAttempt.rows).toEqual([
          { status: outcome, lease_expires_at: null },
        ]);
        expect(await readRunStatus(admin, seed.runId)).toBe(outcome);
      } finally {
        await repository.close();
      }
    },
  );
});

const claimSeededRun = async (
  repository: PostgresEvaluationRunRepository,
  tenantId: string,
  seed: { evaluationPublicId: string; runId: number; runPublicId: string },
) => {
  const claim = await repository.claim(
    {
      evaluationId: seed.evaluationPublicId,
      tenantId,
      runId: seed.runPublicId,
      runInternalId: seed.runId,
      attempt: 1,
    },
    120,
  );
  if (claim.kind !== "claimed") {
    throw new Error(`Expected a claimed run, received ${claim.kind}`);
  }

  return claim.claim;
};

const readLeaseExtendedPastOneMinute = async (
  admin: Client,
  attemptId: number,
) => {
  const result = await admin.query<{ extended: boolean }>(
    "SELECT lease_expires_at > clock_timestamp() + interval '60 seconds' AS extended FROM evaluation_run_attempts WHERE id = $1",
    [attemptId],
  );

  return result.rows[0].extended;
};

const readLeaseExpiry = async (admin: Client, attemptId: number) => {
  const result = await admin.query<{ leaseExpiresAt: string | null }>(
    `
      SELECT to_char(lease_expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS "leaseExpiresAt"
      FROM evaluation_run_attempts
      WHERE id = $1
    `,
    [attemptId],
  );

  return result.rows[0].leaseExpiresAt;
};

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

const seedQueuedRun = async (
  admin: Client,
  params: {
    tenantId: string;
    apiId: number;
    apiPublicId: string;
    userEmail: string;
    taskKeys?: ReadonlyArray<string>;
  },
) => {
  const taskKeys = params.taskKeys ?? ["core.create-resource"];
  const user = await admin.query<{ id: number }>(
    "SELECT id FROM users WHERE email = $1",
    [params.userEmail],
  );
  const evaluationPublicId = `eval_${crypto
    .randomUUID()
    .replaceAll("-", "")
    .slice(0, 15)}`;
  const evaluation = await admin.query<{ id: number }>(
    `
      INSERT INTO evaluations (
        public_id, api_id, created_by_user_id, status, configuration_snapshot,
        run_count, tenant_id, created_at, updated_at
      )
      VALUES ($1, $2, $3, 'queued', $4::json, $5, $6, clock_timestamp(), clock_timestamp())
      RETURNING id
    `,
    [
      evaluationPublicId,
      params.apiId,
      user.rows[0].id,
      JSON.stringify({
        ...validConfigurationSnapshot,
        apiId: params.apiPublicId,
      }),
      taskKeys.length,
      params.tenantId,
    ],
  );
  const evaluationId = evaluation.rows[0].id;

  await admin.query(
    `
      INSERT INTO evaluation_status_history (
        evaluation_id, status, ended_at, duration_ms, tenant_id, created_at, updated_at
      )
      VALUES ($1, 'queued', NULL, NULL, $2, clock_timestamp(), clock_timestamp())
    `,
    [evaluationId, params.tenantId],
  );

  const runs: Array<{ runId: number; runPublicId: string }> = [];

  for (const taskKey of taskKeys) {
    const runPublicId = `run_${crypto
      .randomUUID()
      .replaceAll("-", "")
      .slice(0, 15)}`;
    const run = await admin.query<{ id: number }>(
      `
        INSERT INTO evaluation_runs (
          public_id, evaluation_id, agent_id, task_key, status,
          fencing_token, tenant_id, created_at, updated_at
        )
        VALUES ($1, $2, 'codex', $3, 'queued', 0, $4, clock_timestamp(), clock_timestamp())
        RETURNING id
      `,
      [runPublicId, evaluationId, taskKey, params.tenantId],
    );
    const runId = run.rows[0].id;

    await admin.query(
      `
        INSERT INTO evaluation_run_status_history (
          evaluation_run_id, status, ended_at, duration_ms, tenant_id, created_at, updated_at
        )
        VALUES ($1, 'queued', NULL, NULL, $2, clock_timestamp(), clock_timestamp())
      `,
      [runId, params.tenantId],
    );

    runs.push({ runId, runPublicId });
  }

  return {
    evaluationId,
    evaluationPublicId,
    runs,
    runId: runs[0].runId,
    runPublicId: runs[0].runPublicId,
  };
};

const attemptResult = (
  outcome: EvaluationRunAttemptOutcome,
  failureCategory: EvaluationRunFailureCategory | null,
): EvaluationRunAttemptResult => ({
  outcome,
  reason: outcome === "completed" ? null : `simulated_${outcome}`,
  failureCategory,
  graderId: outcome === "completed" ? "builtin.api-readiness" : null,
  graderStatus: outcome === "completed" ? "pass" : null,
  graderExplanation: null,
  durationMs: 10,
  evidence: [],
  observedEvidence: null,
});

const readEvaluationStatus = async (admin: Client, evaluationId: number) => {
  const result = await admin.query<{ status: string }>(
    "SELECT status FROM evaluations WHERE id = $1",
    [evaluationId],
  );

  return result.rows[0].status;
};

const readEvaluationHistory = async (admin: Client, evaluationId: number) => {
  const result = await admin.query<{ status: string; ended: boolean }>(
    `
      SELECT status, ended_at IS NOT NULL AS ended
      FROM evaluation_status_history
      WHERE evaluation_id = $1
      ORDER BY created_at ASC, id ASC
    `,
    [evaluationId],
  );

  return result.rows;
};

const readRunStatus = async (admin: Client, runId: number) => {
  const result = await admin.query<{ status: string }>(
    "SELECT status FROM evaluation_runs WHERE id = $1",
    [runId],
  );

  return result.rows[0].status;
};
