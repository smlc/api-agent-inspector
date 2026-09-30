import type { EvaluationConfigurationSnapshot } from "@api-agent-inspector/shared";

export type PersistedEvaluationRun = {
  runId: string;
  evaluationId: string;
  runTenantId: string;
  evaluationTenantId: string;
  configurationSnapshot: EvaluationConfigurationSnapshot;
};

export interface EvaluationRunRepository {
  loadByInternalIdAndTenant(
    runInternalId: number,
    tenantId: string,
  ): Promise<PersistedEvaluationRun | null>;
}
