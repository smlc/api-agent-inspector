import type { ArtifactReference } from "@api-agent-inspector/shared";
import type {
  ArtifactScope,
  ArtifactStore,
  SanitizedArtifact,
} from "../../artifact_store.js";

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

const sha256Hex = async (content: Uint8Array): Promise<string> => {
  const digest = await crypto.subtle.digest("SHA-256", content);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
};

export class R2ArtifactStore implements ArtifactStore {
  constructor(private readonly bucket: R2Bucket) {}

  async store(
    scope: ArtifactScope,
    artifact: SanitizedArtifact,
  ): Promise<ArtifactReference> {
    if (!Number.isSafeInteger(scope.attempt) || scope.attempt < 1) {
      throw new Error("Invalid artifact attempt");
    }

    const prefix = [
      scope.tenantId,
      scope.evaluationId,
      scope.runId,
      `attempt-${scope.attempt}`,
    ].join("/");
    const key = [prefix, ...artifactPathSegments(artifact.path)].join("/");
    if (!key.startsWith(`${prefix}/`)) {
      throw new Error("Artifact key is outside its scope");
    }

    const sha256 = await sha256Hex(artifact.content);
    await this.bucket.put(key, artifact.content, {
      httpMetadata: { contentType: artifact.contentType },
    });

    return {
      storage: "r2",
      key,
      contentType: artifact.contentType,
      size: artifact.content.byteLength,
      sha256,
      redaction: artifact.redaction,
    };
  }
}
