import type { Artifact } from "@api-agent-inspector/execution";
import type {
  ArtifactDiagnosticReason,
  ArtifactRedactionStatus,
} from "@api-agent-inspector/shared";
import type { SanitizedArtifact } from "../artifact_store.js";
import { freeText, type AttemptRedactor } from "./attempt_redactor.js";

export type ArtifactRefusalReason = Exclude<
  ArtifactDiagnosticReason,
  "collection_failed"
>;

export type ArtifactSanitizationResult =
  | { kind: "clean"; artifact: SanitizedArtifact }
  | { kind: "refused"; reason: ArtifactRefusalReason };

const contentTypesByExtension: Readonly<Record<string, string>> = {
  ".json": "application/json",
  ".md": "text/markdown",
  ".html": "text/html",
};

export function contentTypeForPath(path: string): string {
  const dot = path.lastIndexOf(".");
  const extension = dot === -1 ? "" : path.slice(dot).toLowerCase();
  return contentTypesByExtension[extension] ?? "text/plain";
}

const strictUtf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function sanitizeArtifact(
  artifact: Artifact,
  redactor: AttemptRedactor,
): ArtifactSanitizationResult {
  if (artifact.content.includes(0)) {
    return { kind: "refused", reason: "binary_not_sanitizable" };
  }

  let text: string;
  try {
    text = strictUtf8.decode(artifact.content);
  } catch {
    return { kind: "refused", reason: "invalid_utf8" };
  }

  const redacted = redactor.text(freeText(text));
  if (redactor.encodedForms().some((form) => redacted.includes(form))) {
    return { kind: "refused", reason: "encoded_secret_detected" };
  }

  const redaction: ArtifactRedactionStatus =
    redacted === text ? "none" : "text_redacted";
  return {
    kind: "clean",
    artifact: {
      path: artifact.path,
      content: new TextEncoder().encode(redacted),
      contentType: contentTypeForPath(artifact.path),
      redaction,
    },
  };
}
