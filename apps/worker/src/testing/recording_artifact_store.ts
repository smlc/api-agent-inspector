import type { Artifact } from "@api-agent-inspector/execution";
import type { ArtifactReference } from "@api-agent-inspector/shared";
import type { ArtifactScope, ArtifactStore } from "../artifact_store.js";

export class RecordingArtifactStore implements ArtifactStore {
  readonly scopes: ArtifactScope[] = [];

  async store(
    scope: ArtifactScope,
    artifact: Artifact,
  ): Promise<ArtifactReference> {
    this.scopes.push(scope);
    return {
      storage: "r2",
      key: `${scope.tenantId}/${scope.runId}/${artifact.path}`,
      contentType: artifact.contentType,
      size: artifact.content.byteLength,
    };
  }
}
