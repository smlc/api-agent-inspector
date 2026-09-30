import type { Artifact } from "@api-agent-inspector/execution";
import type { ArtifactReference } from "@api-agent-inspector/shared";

export interface ArtifactScope {
  tenantId: string;
  evaluationId: string;
  runId: string;
  attempt: number;
}

export interface ArtifactStore {
  store(scope: ArtifactScope, artifact: Artifact): Promise<ArtifactReference>;
}
