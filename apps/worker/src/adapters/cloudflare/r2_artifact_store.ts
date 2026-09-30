import type { Artifact } from "@api-agent-inspector/execution";
import type { ArtifactReference } from "@api-agent-inspector/shared";
import type { ArtifactScope, ArtifactStore } from "../../artifact_store.js";

const artifactPathSegments = (path: string): string[] => {
  const segments = path.split("/").filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === "." || segment === "..") ||
    path.includes("\0")
  ) {
    throw new Error("Invalid artifact path");
  }
  return segments.map(encodeURIComponent);
};

export class R2ArtifactStore implements ArtifactStore {
  constructor(private readonly bucket: R2Bucket) {}

  async store(
    scope: ArtifactScope,
    artifact: Artifact,
  ): Promise<ArtifactReference> {
    if (!Number.isSafeInteger(scope.attempt) || scope.attempt < 1) {
      throw new Error("Invalid artifact attempt");
    }

    const key = [
      scope.tenantId,
      scope.evaluationId,
      scope.runId,
      `attempt-${scope.attempt}`,
      ...artifactPathSegments(artifact.path),
    ].join("/");

    await this.bucket.put(key, artifact.content, {
      httpMetadata: { contentType: artifact.contentType },
    });

    return {
      storage: "r2",
      key,
      contentType: artifact.contentType,
      size: artifact.content.byteLength,
    };
  }
}
