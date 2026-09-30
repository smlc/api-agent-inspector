import { Client, type QueryResultRow } from "pg";

export type PersistedEvaluationRun = {
  runId: string;
  evaluationId: string;
  runTenantId: string;
  evaluationTenantId: string;
  configurationSnapshot: unknown;
};

export interface EvaluationRunRepository {
  loadByInternalIdAndTenant(
    runInternalId: number,
    tenantId: string,
  ): Promise<PersistedEvaluationRun | null>;
}

type EvaluationRunRow = QueryResultRow & PersistedEvaluationRun;

export class PostgresEvaluationRunRepository implements EvaluationRunRepository {
  private readonly client: Client;
  private connected = false;

  constructor(connectionString: string) {
    this.client = new Client({ connectionString });
  }

  async loadByInternalIdAndTenant(
    runInternalId: number,
    tenantId: string,
  ): Promise<PersistedEvaluationRun | null> {
    if (!this.connected) {
      await this.client.connect();
      this.connected = true;
    }

    const result = await this.client.query<EvaluationRunRow>(
      `
        SELECT
          run.public_id AS "runId",
          evaluation.public_id AS "evaluationId",
          run.tenant_id AS "runTenantId",
          evaluation.tenant_id AS "evaluationTenantId",
          evaluation.configuration_snapshot AS "configurationSnapshot"
        FROM evaluation_runs AS run
        INNER JOIN evaluations AS evaluation
          ON evaluation.id = run.evaluation_id
        WHERE run.id = $1
          AND run.tenant_id = $2
        LIMIT 1
      `,
      [runInternalId, tenantId],
    );

    return result.rows[0] ?? null;
  }

  async close(): Promise<void> {
    if (this.connected) {
      this.connected = false;
      await this.client.end();
    }
  }
}
