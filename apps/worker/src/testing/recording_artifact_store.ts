import type { ArtifactReference } from "@api-agent-inspector/shared";
import type {
  ArtifactScope,
  ArtifactStore,
  SanitizedArtifact,
} from "../artifact_store.js";

export interface StoredArtifactRecording {
  scope: ArtifactScope;
  artifact: SanitizedArtifact;
  reference: ArtifactReference;
}

export class RecordingArtifactStore implements ArtifactStore {
  readonly scopes: ArtifactScope[] = [];
  readonly stored: StoredArtifactRecording[] = [];
  failStore: Error | undefined;

  async store(
    scope: ArtifactScope,
    artifact: SanitizedArtifact,
  ): Promise<ArtifactReference> {
    if (this.failStore) {
      throw this.failStore;
    }
    this.scopes.push(scope);
    const reference: ArtifactReference = {
      storage: "r2",
      key: [
        scope.tenantId,
        scope.evaluationId,
        scope.runId,
        `attempt-${scope.attempt}`,
        ...artifact.path.split("/").filter(Boolean),
      ].join("/"),
      contentType: artifact.contentType,
      size: artifact.content.byteLength,
      sha256: "0".repeat(64),
      redaction: artifact.redaction,
    };
    this.stored.push({ scope, artifact, reference });
    return reference;
  }

  contentOf(pathSuffix: string): string | undefined {
    const match = this.stored.find(({ artifact }) =>
      artifact.path.endsWith(pathSuffix),
    );
    return match === undefined
      ? undefined
      : new TextDecoder().decode(match.artifact.content);
  }
}
