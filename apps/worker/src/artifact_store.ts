import type { Artifact } from "@api-agent-inspector/execution";
import type {
  ArtifactRedactionStatus,
  ArtifactReference,
} from "@api-agent-inspector/shared";

export interface ArtifactScope {
  tenantId: string;
  evaluationId: string;
  runId: string;
  attempt: number;
}

export interface SanitizedArtifact extends Artifact {
  redaction: ArtifactRedactionStatus;
}

export interface ArtifactStore {
  store(
    scope: ArtifactScope,
    artifact: SanitizedArtifact,
  ): Promise<ArtifactReference>;
}
