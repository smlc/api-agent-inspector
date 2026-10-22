import {
  isEvaluationConfigurationSnapshot,
  type EvaluationAgentId,
  type EvaluationConfigurationSnapshot,
  type EvaluationRunAttemptResult,
  type EvaluationRunQueueMessage,
  type EvaluationStatus,
} from "@api-agent-inspector/shared";
import type { QueryResultRow } from "pg";
import { Client } from "pg";
import { deriveEvaluationStatus } from "../../run/evaluation_status.js";
import { parseEvaluationRunQueueMessage } from "../../run/message_parser.js";
import type {
  ClaimedEvaluationRun,
  EvaluationRunClaimOutcome,
  EvaluationRunExecutionPhase,
  EvaluationRunRepository,
  ClaimedRetryDispatches,
  PendingRetryDispatch,
} from "../../run/repository.js";

type RunRow = QueryResultRow & {
  runId: string;
  evaluationId: string;
  runInternalId: number;
  runTenantId: string;
  evaluationTenantId: string;
  agentId: string;
  taskKey: string;
  status: string;
  fencingToken: string;
  configurationSnapshot: EvaluationConfigurationSnapshot;
};

type AttemptRow = QueryResultRow & {
  id: number;
  attempt: number;
  status: string;
  leaseActive: boolean;
};

type RecoveryRow = QueryResultRow & {
  runInternalId: number;
  runId: string;
  evaluationId: string;
  tenantId: string;
  attemptId: number;
  attempt: number;
  fencingToken: string;
};

type OutboxRow = QueryResultRow & {
  id: number;
  payload: unknown;
};

const activeRunStatuses = ["claimed", "provisioning", "running", "grading"];
const terminalRunStatuses = [
  "completed",
  "skipped",
  "failed",
  "timed_out",
  "cancelled",
];

export class PostgresEvaluationRunRepository implements EvaluationRunRepository {
  private readonly client: Client;
  private connected = false;

  constructor(connectionString: string) {
    this.client = new Client({ connectionString });
  }

  async claim(
    message: EvaluationRunQueueMessage,
    leaseDurationSeconds: number,
  ): Promise<EvaluationRunClaimOutcome> {
    return this.transaction(async (client) => {
      const runResult = await client.query<RunRow>(
        `
          SELECT
            run.public_id AS "runId",
            evaluation.public_id AS "evaluationId",
            run.id AS "runInternalId",
            run.tenant_id AS "runTenantId",
            evaluation.tenant_id AS "evaluationTenantId",
            run.agent_id AS "agentId",
            run.task_key AS "taskKey",
            run.status,
            run.fencing_token::text AS "fencingToken",
            evaluation.configuration_snapshot AS "configurationSnapshot"
          FROM evaluation_runs AS run
          INNER JOIN evaluations AS evaluation
            ON evaluation.id = run.evaluation_id
          WHERE run.id = $1
            AND run.tenant_id = $2
            AND run.public_id = $3
            AND evaluation.public_id = $4
            AND evaluation.tenant_id = $2
          FOR UPDATE OF run
        `,
        [
          message.runInternalId,
          message.tenantId,
          message.runId,
          message.evaluationId,
        ],
      );
      const persistedRun = runResult.rows[0];

      if (!persistedRun) {
        return { kind: "unknown_run" };
      }

      if (
        !isEvaluationConfigurationSnapshot(persistedRun.configurationSnapshot)
      ) {
        return { kind: "invalid_snapshot" };
      }

      if (
        !persistedRun.configurationSnapshot.agentIds.includes(
          persistedRun.agentId as EvaluationAgentId,
        )
      ) {
        return { kind: "invalid_snapshot" };
      }

      if (terminalRunStatuses.includes(persistedRun.status)) {
        return { kind: "already_terminal" };
      }

      const attemptsResult = await client.query<AttemptRow>(
        `
          SELECT
            id,
            attempt,
            status,
            lease_expires_at > clock_timestamp() AS "leaseActive"
          FROM evaluation_run_attempts
          WHERE evaluation_run_id = $1
            AND tenant_id = $2
          ORDER BY attempt DESC
          FOR UPDATE
        `,
        [message.runInternalId, message.tenantId],
      );
      const latestAttempt = attemptsResult.rows[0];

      if (latestAttempt && message.attempt < latestAttempt.attempt) {
        return { kind: "stale" };
      }

      if (latestAttempt && message.attempt > latestAttempt.attempt + 1) {
        return { kind: "attempt_out_of_range" };
      }

      let attemptId: number;

      if (latestAttempt && message.attempt === latestAttempt.attempt) {
        if (activeRunStatuses.includes(latestAttempt.status)) {
          return latestAttempt.leaseActive
            ? { kind: "already_active" }
            : { kind: "stale" };
        }

        if (latestAttempt.status !== "queued") {
          return { kind: "stale" };
        }

        attemptId = latestAttempt.id;
      } else {
        if (persistedRun.status !== "queued") {
          return { kind: "not_claimable" };
        }

        if (
          (latestAttempt === undefined && message.attempt !== 1) ||
          (latestAttempt !== undefined &&
            message.attempt !== latestAttempt.attempt + 1)
        ) {
          return { kind: "attempt_out_of_range" };
        }

        const attemptResult = await client.query<{ id: number }>(
          `
            INSERT INTO evaluation_run_attempts (
              evaluation_run_id,
              attempt,
              status,
              tenant_id,
              created_at,
              updated_at
            )
            VALUES ($1, $2, 'queued', $3, clock_timestamp(), clock_timestamp())
            RETURNING id
          `,
          [message.runInternalId, message.attempt, message.tenantId],
        );
        attemptId = attemptResult.rows[0].id;
      }

      const fencingResult = await client.query<{ fencingToken: string }>(
        `
          UPDATE evaluation_runs
          SET fencing_token = fencing_token + 1,
              status = 'claimed',
              updated_at = clock_timestamp()
          WHERE id = $1
            AND tenant_id = $2
            AND fencing_token = $3::bigint
            AND status = 'queued'
          RETURNING fencing_token::text AS "fencingToken"
        `,
        [message.runInternalId, message.tenantId, persistedRun.fencingToken],
      );
      const fencingToken = fencingResult.rows[0]?.fencingToken;

      if (!fencingToken) {
        throw new Error("Evaluation run claim was superseded");
      }

      const attemptClaimResult = await client.query<{ leaseExpiresAt: Date }>(
        `
          UPDATE evaluation_run_attempts
          SET status = 'claimed',
              fencing_token = $2::bigint,
              lease_expires_at = clock_timestamp() + make_interval(secs => $3::int),
              started_at = COALESCE(started_at, clock_timestamp()),
              updated_at = clock_timestamp()
          WHERE id = $1
            AND evaluation_run_id = $4
            AND tenant_id = $5
            AND status = 'queued'
          RETURNING lease_expires_at AS "leaseExpiresAt"
        `,
        [
          attemptId,
          fencingToken,
          leaseDurationSeconds,
          message.runInternalId,
          message.tenantId,
        ],
      );
      const leaseExpiresAt = attemptClaimResult.rows[0]?.leaseExpiresAt;

      if (!leaseExpiresAt) {
        throw new Error("Evaluation run attempt could not be claimed");
      }

      await this.transitionRunStatus(
        client,
        message.runInternalId,
        message.tenantId,
        "claimed",
        fencingToken,
      );
      await this.syncEvaluationStatus(
        client,
        message.evaluationId,
        message.tenantId,
      );

      return {
        kind: "claimed",
        claim: {
          message,
          persistedRun: {
            ...persistedRun,
            agentId: persistedRun.agentId as EvaluationAgentId,
            status: "claimed",
          },
          attemptId,
          fencingToken,
          leaseExpiresAt: leaseExpiresAt.toISOString(),
        },
      };
    });
  }

  async transitionRunPhase(
    claim: ClaimedEvaluationRun,
    phase: EvaluationRunExecutionPhase,
  ): Promise<boolean> {
    return this.transaction(async (client) => {
      const currentClaim = await client.query<{ id: number }>(
        `
          SELECT attempt.id
          FROM evaluation_runs AS run
          INNER JOIN evaluations AS evaluation
            ON evaluation.id = run.evaluation_id
          INNER JOIN evaluation_run_attempts AS attempt
            ON attempt.evaluation_run_id = run.id
          WHERE run.id = $1
            AND run.tenant_id = $2
            AND run.public_id = $3
            AND evaluation.public_id = $4
            AND evaluation.tenant_id = $2
            AND run.fencing_token = $5::bigint
            AND run.status IN ('claimed', 'provisioning', 'running')
            AND attempt.id = $6
            AND attempt.attempt = $7
            AND attempt.fencing_token = $5::bigint
            AND attempt.status = 'claimed'
            AND attempt.lease_expires_at > clock_timestamp()
          FOR UPDATE OF run, attempt
        `,
        [
          claim.persistedRun.runInternalId,
          claim.message.tenantId,
          claim.message.runId,
          claim.message.evaluationId,
          claim.fencingToken,
          claim.attemptId,
          claim.message.attempt,
        ],
      );

      if (currentClaim.rows.length !== 1) {
        return false;
      }

      const runUpdate = await client.query(
        `
          UPDATE evaluation_runs AS run
          SET status = $4,
              updated_at = clock_timestamp()
          WHERE run.id = $1
            AND run.tenant_id = $2
            AND run.fencing_token = $3::bigint
            AND run.status IN ('claimed', 'provisioning', 'running')
          RETURNING run.id
        `,
        [
          claim.persistedRun.runInternalId,
          claim.message.tenantId,
          claim.fencingToken,
          phase,
        ],
      );

      if (runUpdate.rowCount !== 1) {
        throw new Error("Evaluation run phase transition was superseded");
      }

      await this.transitionRunStatus(
        client,
        claim.persistedRun.runInternalId,
        claim.message.tenantId,
        phase,
        claim.fencingToken,
      );
      await this.syncEvaluationStatus(
        client,
        claim.message.evaluationId,
        claim.message.tenantId,
      );
      return true;
    });
  }

  async renewLease(
    claim: ClaimedEvaluationRun,
    leaseDurationSeconds: number,
  ): Promise<boolean> {
    return this.transaction(async (client) => {
      const currentClaim = await client.query<{ id: number }>(
        `
          SELECT attempt.id
          FROM evaluation_runs AS run
          INNER JOIN evaluations AS evaluation
            ON evaluation.id = run.evaluation_id
          INNER JOIN evaluation_run_attempts AS attempt
            ON attempt.evaluation_run_id = run.id
          WHERE run.id = $1
            AND run.tenant_id = $2
            AND run.public_id = $3
            AND evaluation.public_id = $4
            AND evaluation.tenant_id = $2
            AND run.fencing_token = $5::bigint
            AND run.status IN ('claimed', 'provisioning', 'running', 'grading')
            AND attempt.id = $6
            AND attempt.attempt = $7
            AND attempt.fencing_token = $5::bigint
            AND attempt.status = 'claimed'
            AND attempt.lease_expires_at > clock_timestamp()
          FOR UPDATE OF run, attempt
        `,
        [
          claim.persistedRun.runInternalId,
          claim.message.tenantId,
          claim.message.runId,
          claim.message.evaluationId,
          claim.fencingToken,
          claim.attemptId,
          claim.message.attempt,
        ],
      );

      if (currentClaim.rows.length !== 1) {
        return false;
      }

      const renewal = await client.query(
        `
          UPDATE evaluation_run_attempts
          SET lease_expires_at = clock_timestamp() + make_interval(secs => $4::int),
              updated_at = clock_timestamp()
          WHERE id = $1
            AND tenant_id = $2
            AND fencing_token = $3::bigint
            AND status = 'claimed'
            AND lease_expires_at > clock_timestamp()
          RETURNING id
        `,
        [
          claim.attemptId,
          claim.message.tenantId,
          claim.fencingToken,
          leaseDurationSeconds,
        ],
      );

      return renewal.rowCount === 1;
    });
  }

  async completeAttempt(
    claim: ClaimedEvaluationRun,
    result: EvaluationRunAttemptResult,
  ): Promise<boolean> {
    const terminalStatus = result.outcome;
    const evidenceReferences = result.observedEvidence?.artifacts ?? [];

    return this.transaction(async (client) => {
      const currentClaim = await client.query<{ id: number }>(
        `
          SELECT attempt.id
          FROM evaluation_runs AS run
          INNER JOIN evaluations AS evaluation
            ON evaluation.id = run.evaluation_id
          INNER JOIN evaluation_run_attempts AS attempt
            ON attempt.evaluation_run_id = run.id
          WHERE run.id = $1
            AND run.tenant_id = $2
            AND run.public_id = $3
            AND evaluation.public_id = $4
            AND evaluation.tenant_id = $2
            AND run.fencing_token = $5::bigint
            AND run.status IN ('claimed', 'provisioning', 'running', 'grading')
            AND attempt.id = $6
            AND attempt.attempt = $7
            AND attempt.fencing_token = $5::bigint
            AND attempt.status = 'claimed'
            AND attempt.lease_expires_at > clock_timestamp()
          FOR UPDATE OF run, attempt
        `,
        [
          claim.persistedRun.runInternalId,
          claim.message.tenantId,
          claim.message.runId,
          claim.message.evaluationId,
          claim.fencingToken,
          claim.attemptId,
          claim.message.attempt,
        ],
      );

      if (currentClaim.rows.length !== 1) {
        return false;
      }

      const runUpdate = await client.query(
        `
          UPDATE evaluation_runs AS run
          SET status = $4,
              updated_at = clock_timestamp()
          WHERE run.id = $1
            AND run.tenant_id = $2
            AND run.fencing_token = $3::bigint
            AND run.status IN ('claimed', 'provisioning', 'running', 'grading')
            AND EXISTS (
              SELECT 1
              FROM evaluation_run_attempts AS active_attempt
              WHERE active_attempt.id = $5
                AND active_attempt.evaluation_run_id = run.id
                AND active_attempt.tenant_id = run.tenant_id
                AND active_attempt.fencing_token = $3::bigint
                AND active_attempt.status = 'claimed'
                AND active_attempt.lease_expires_at > clock_timestamp()
            )
          RETURNING run.id
        `,
        [
          claim.persistedRun.runInternalId,
          claim.message.tenantId,
          claim.fencingToken,
          terminalStatus,
          claim.attemptId,
        ],
      );

      if (runUpdate.rowCount !== 1) {
        throw new Error("Evaluation run claim was superseded");
      }

      const attemptUpdate = await client.query(
        `
          UPDATE evaluation_run_attempts AS attempt
          SET status = $4,
              failure_category = $5,
              lease_expires_at = NULL,
              completed_at = clock_timestamp(),
              updated_at = clock_timestamp()
          WHERE attempt.id = $1
            AND attempt.tenant_id = $2
            AND attempt.fencing_token = $3::bigint
            AND attempt.status = 'claimed'
            AND attempt.lease_expires_at > clock_timestamp()
            AND EXISTS (
              SELECT 1
              FROM evaluation_runs AS run
              WHERE run.id = attempt.evaluation_run_id
                AND run.tenant_id = attempt.tenant_id
                AND run.fencing_token = $3::bigint
                AND run.status = $4
            )
          RETURNING attempt.id
        `,
        [
          claim.attemptId,
          claim.message.tenantId,
          claim.fencingToken,
          terminalStatus,
          result.failureCategory,
        ],
      );

      if (attemptUpdate.rowCount !== 1) {
        throw new Error("Evaluation run attempt claim was superseded");
      }

      const resultInsert = await client.query(
        `
          INSERT INTO evaluation_run_results (
            evaluation_run_attempt_id,
            outcome,
            result,
            evidence_references,
            tenant_id,
            created_at,
            updated_at
          )
          SELECT $1, $2::varchar, $3::json, $4::json, $5, clock_timestamp(), clock_timestamp()
          WHERE EXISTS (
            SELECT 1
            FROM evaluation_runs AS run
            INNER JOIN evaluation_run_attempts AS attempt
              ON attempt.evaluation_run_id = run.id
            WHERE run.id = $6
              AND run.tenant_id = $5
              AND run.fencing_token = $7::bigint
              AND attempt.id = $1
              AND attempt.tenant_id = $5
              AND attempt.fencing_token = $7::bigint
              AND attempt.status = $2
          )
        `,
        [
          claim.attemptId,
          terminalStatus,
          JSON.stringify(result),
          JSON.stringify(evidenceReferences),
          claim.message.tenantId,
          claim.persistedRun.runInternalId,
          claim.fencingToken,
        ],
      );

      if (resultInsert.rowCount !== 1) {
        throw new Error("Evaluation run result mutation was superseded");
      }

      await this.transitionRunStatus(
        client,
        claim.persistedRun.runInternalId,
        claim.message.tenantId,
        terminalStatus,
        claim.fencingToken,
      );
      await this.syncEvaluationStatus(
        client,
        claim.message.evaluationId,
        claim.message.tenantId,
      );
      return true;
    });
  }

  async recoverExpiredAttempts(
    batchSize: number,
    maxAttempts: number,
  ): Promise<number> {
    return this.transaction(async (client) => {
      const candidates = await client.query<RecoveryRow>(
        `
          SELECT
            run.id AS "runInternalId",
            run.public_id AS "runId",
            evaluation.public_id AS "evaluationId",
            run.tenant_id AS "tenantId",
            attempt.id AS "attemptId",
            attempt.attempt,
            attempt.fencing_token::text AS "fencingToken"
          FROM evaluation_run_attempts AS attempt
          INNER JOIN evaluation_runs AS run
            ON run.id = attempt.evaluation_run_id
          INNER JOIN evaluations AS evaluation
            ON evaluation.id = run.evaluation_id
          WHERE attempt.status IN ('claimed', 'provisioning', 'running', 'grading')
            AND attempt.lease_expires_at <= clock_timestamp()
            AND attempt.fencing_token = run.fencing_token
            AND run.status IN ('claimed', 'provisioning', 'running', 'grading')
          ORDER BY attempt.lease_expires_at ASC
          LIMIT $1
          FOR UPDATE OF run, attempt SKIP LOCKED
        `,
        [batchSize],
      );

      let recoveredCount = 0;

      for (const expired of candidates.rows) {
        const attemptUpdate = await client.query(
          `
            UPDATE evaluation_run_attempts
            SET status = 'expired',
                failure_category = 'lease_expired',
                lease_expires_at = NULL,
                completed_at = clock_timestamp(),
                updated_at = clock_timestamp()
            WHERE id = $1
              AND evaluation_run_id = $2
              AND tenant_id = $3
              AND fencing_token = $4::bigint
              AND status IN ('claimed', 'provisioning', 'running', 'grading')
              AND lease_expires_at <= clock_timestamp()
            RETURNING id
          `,
          [
            expired.attemptId,
            expired.runInternalId,
            expired.tenantId,
            expired.fencingToken,
          ],
        );

        if (attemptUpdate.rowCount !== 1) {
          continue;
        }

        const nextAttempt = expired.attempt + 1;
        const nextRunStatus =
          nextAttempt <= maxAttempts ? "queued" : "timed_out";
        const runUpdate = await client.query(
          `
            UPDATE evaluation_runs
            SET status = $1,
                fencing_token = fencing_token + 1,
                updated_at = clock_timestamp()
            WHERE id = $2
              AND tenant_id = $3
              AND fencing_token = $4::bigint
              AND status IN ('claimed', 'provisioning', 'running', 'grading')
            RETURNING id
          `,
          [
            nextRunStatus,
            expired.runInternalId,
            expired.tenantId,
            expired.fencingToken,
          ],
        );

        if (runUpdate.rowCount !== 1) {
          throw new Error("Expired evaluation run was superseded");
        }

        recoveredCount += 1;

        await this.transitionRunStatus(
          client,
          expired.runInternalId,
          expired.tenantId,
          nextRunStatus,
          (BigInt(expired.fencingToken) + 1n).toString(),
        );
        await this.syncEvaluationStatus(
          client,
          expired.evaluationId,
          expired.tenantId,
        );

        if (nextAttempt <= maxAttempts) {
          await client.query(
            `
              INSERT INTO evaluation_run_attempts (
                evaluation_run_id,
                attempt,
                status,
                tenant_id,
                created_at,
                updated_at
              )
              VALUES ($1, $2, 'queued', $3, clock_timestamp(), clock_timestamp())
            `,
            [expired.runInternalId, nextAttempt, expired.tenantId],
          );

          const retryMessage: EvaluationRunQueueMessage = {
            evaluationId: expired.evaluationId,
            tenantId: expired.tenantId,
            runId: expired.runId,
            runInternalId: expired.runInternalId,
            attempt: nextAttempt,
          };

          const outboxResult = await client.query(
            `
              INSERT INTO evaluation_outbox (
                evaluation_id,
                run_id,
                event_type,
                attempt,
                payload,
                tenant_id,
                created_at,
                updated_at
              )
              SELECT
                evaluation.id,
                $1,
                'evaluation.run.retry_queued',
                $2,
                $3::json,
                $4,
                clock_timestamp(),
                clock_timestamp()
              FROM evaluations AS evaluation
              WHERE evaluation.public_id = $5
                AND evaluation.tenant_id = $4
            `,
            [
              expired.runInternalId,
              nextAttempt,
              JSON.stringify(retryMessage),
              expired.tenantId,
              expired.evaluationId,
            ],
          );

          if (outboxResult.rowCount !== 1) {
            throw new Error("Retry dispatch intent could not be recorded");
          }
        }
      }

      return recoveredCount;
    });
  }

  async claimPendingRetryDispatches(
    batchSize: number,
    leaseDurationSeconds: number,
  ): Promise<ClaimedRetryDispatches> {
    return this.transaction(async (client) => {
      const rows = await client.query<OutboxRow>(
        `
          SELECT id, payload
          FROM evaluation_outbox
          WHERE event_type = 'evaluation.run.retry_queued'
            AND published_at IS NULL
            AND (
              dispatch_lease_expires_at IS NULL
              OR dispatch_lease_expires_at <= clock_timestamp()
            )
          ORDER BY created_at ASC
          LIMIT $1
          FOR UPDATE SKIP LOCKED
        `,
        [batchSize],
      );
      const pending: PendingRetryDispatch[] = [];
      const quarantinedOutboxIds: number[] = [];

      for (const row of rows.rows) {
        const message = parseEvaluationRunQueueMessage(row.payload);

        if (!message) {
          quarantinedOutboxIds.push(row.id);
          continue;
        }

        const claimToken = crypto.randomUUID();
        const claimResult = await client.query(
          `
            UPDATE evaluation_outbox
            SET dispatch_claim_token = $2,
                dispatch_lease_expires_at = clock_timestamp() + make_interval(secs => $3::int),
                updated_at = clock_timestamp()
            WHERE id = $1
              AND published_at IS NULL
            RETURNING id
          `,
          [row.id, claimToken, leaseDurationSeconds],
        );

        if (claimResult.rowCount !== 1) {
          continue;
        }

        pending.push({ outboxId: row.id, claimToken, message });
      }

      return { pending, quarantinedOutboxIds };
    });
  }

  async markRetryDispatchPublished(
    outboxId: number,
    claimToken: string,
  ): Promise<boolean> {
    if (!this.connected) {
      await this.client.connect();
      this.connected = true;
    }

    const result = await this.client.query(
      `
        UPDATE evaluation_outbox
        SET published_at = clock_timestamp(),
            dispatch_claim_token = NULL,
            dispatch_lease_expires_at = NULL,
            updated_at = clock_timestamp()
        WHERE id = $1
          AND event_type = 'evaluation.run.retry_queued'
          AND published_at IS NULL
          AND dispatch_claim_token = $2
        RETURNING id
      `,
      [outboxId, claimToken],
    );

    return result.rowCount === 1;
  }

  async close(): Promise<void> {
    if (this.connected) {
      this.connected = false;
      await this.client.end();
    }
  }

  private async syncEvaluationStatus(
    client: Client,
    evaluationPublicId: string,
    tenantId: string,
  ) {
    const evaluation = await client.query<{ id: number }>(
      `
        SELECT id
        FROM evaluations
        WHERE public_id = $1
          AND tenant_id = $2
        FOR UPDATE
      `,
      [evaluationPublicId, tenantId],
    );
    const evaluationInternalId = evaluation.rows[0]?.id;

    if (evaluationInternalId === undefined) {
      throw new Error("Evaluation status mutation was superseded");
    }

    const runs = await client.query<{ status: string }>(
      `
        SELECT status
        FROM evaluation_runs
        WHERE evaluation_id = $1
          AND tenant_id = $2
      `,
      [evaluationInternalId, tenantId],
    );

    await this.transitionEvaluationStatus(
      client,
      evaluationInternalId,
      tenantId,
      deriveEvaluationStatus(runs.rows.map((run) => run.status)),
    );
  }

  private async transitionEvaluationStatus(
    client: Client,
    evaluationInternalId: number,
    tenantId: string,
    status: EvaluationStatus,
  ) {
    const currentPeriod = await client.query<{
      id: number;
      status: string;
    }>(
      `
        SELECT id, status
        FROM evaluation_status_history
        WHERE evaluation_id = $1
          AND tenant_id = $2
          AND ended_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
      `,
      [evaluationInternalId, tenantId],
    );
    const current = currentPeriod.rows[0];

    if (current?.status === status) {
      return;
    }

    if (current) {
      await client.query(
        `
          UPDATE evaluation_status_history
          SET ended_at = clock_timestamp(),
              duration_ms = GREATEST(
                0,
                FLOOR(EXTRACT(EPOCH FROM (clock_timestamp() - created_at)) * 1000)::integer
              ),
              updated_at = clock_timestamp()
          WHERE id = $1
            AND tenant_id = $2
            AND evaluation_id = $3
        `,
        [current.id, tenantId, evaluationInternalId],
      );
    }

    const evaluationUpdate = await client.query(
      `
        UPDATE evaluations
        SET status = $3,
            updated_at = clock_timestamp()
        WHERE id = $1
          AND tenant_id = $2
      `,
      [evaluationInternalId, tenantId, status],
    );

    if (evaluationUpdate.rowCount !== 1) {
      throw new Error("Evaluation status mutation was superseded");
    }

    const insertResult = await client.query(
      `
        INSERT INTO evaluation_status_history (
          evaluation_id,
          status,
          ended_at,
          duration_ms,
          tenant_id,
          created_at,
          updated_at
        )
        SELECT $1, $2, NULL, NULL, $3, clock_timestamp(), clock_timestamp()
        WHERE EXISTS (
          SELECT 1
          FROM evaluations
          WHERE id = $1
            AND tenant_id = $3
        )
      `,
      [evaluationInternalId, status, tenantId],
    );

    if (insertResult.rowCount !== 1) {
      throw new Error("Evaluation status mutation was superseded");
    }
  }

  private async transitionRunStatus(
    client: Client,
    runInternalId: number,
    tenantId: string,
    status: string,
    fencingToken: string,
  ) {
    const currentPeriod = await client.query<{
      id: number;
      status: string;
    }>(
      `
        SELECT id, status
        FROM evaluation_run_status_history
        WHERE evaluation_run_id = $1
          AND tenant_id = $2
          AND ended_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
      `,
      [runInternalId, tenantId],
    );
    const current = currentPeriod.rows[0];

    if (current?.status === status) {
      return;
    }

    if (current) {
      await client.query(
        `
          UPDATE evaluation_run_status_history
          SET ended_at = clock_timestamp(),
              duration_ms = GREATEST(
                0,
                FLOOR(EXTRACT(EPOCH FROM (clock_timestamp() - created_at)) * 1000)::integer
              ),
              updated_at = clock_timestamp()
          WHERE id = $1
            AND tenant_id = $2
            AND EXISTS (
              SELECT 1
              FROM evaluation_runs AS run
              WHERE run.id = evaluation_run_status_history.evaluation_run_id
                AND run.tenant_id = evaluation_run_status_history.tenant_id
                AND run.fencing_token = $3::bigint
            )
        `,
        [current.id, tenantId, fencingToken],
      );
    }

    const insertResult = await client.query(
      `
        INSERT INTO evaluation_run_status_history (
          evaluation_run_id,
          status,
          ended_at,
          duration_ms,
          tenant_id,
          created_at,
          updated_at
        )
        SELECT $1, $2, NULL, NULL, $3, clock_timestamp(), clock_timestamp()
        WHERE EXISTS (
          SELECT 1
          FROM evaluation_runs AS run
          WHERE run.id = $1
            AND run.tenant_id = $3
            AND run.fencing_token = $4::bigint
        )
      `,
      [runInternalId, status, tenantId, fencingToken],
    );

    if (insertResult.rowCount !== 1) {
      throw new Error("Evaluation run status mutation was superseded");
    }
  }

  private async transaction<T>(operation: (client: Client) => Promise<T>) {
    if (!this.connected) {
      await this.client.connect();
      this.connected = true;
    }

    await this.client.query("BEGIN");

    try {
      const result = await operation(this.client);
      await this.client.query("COMMIT");
      return result;
    } catch (error) {
      await this.client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  }
}
