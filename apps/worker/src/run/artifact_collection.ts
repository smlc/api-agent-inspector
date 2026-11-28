import type {
  Artifact,
  EnvironmentHandle,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import type {
  ArtifactDiagnostic,
  ArtifactReference,
} from "@api-agent-inspector/shared";
import type { ArtifactScope, ArtifactStore } from "../artifact_store.js";
import type { AttemptRedactor } from "./attempt_redactor.js";
import { sanitizeArtifact } from "./artifact_sanitizer.js";

export interface CollectedArtifacts {
  references: ArtifactReference[];
  diagnostics: ArtifactDiagnostic[];
}

export interface StoreArtifactsInput {
  artifacts: ReadonlyArray<Artifact>;
  scope: ArtifactScope;
  store: ArtifactStore;
  redactor: AttemptRedactor;
}

export async function storeArtifacts(
  input: StoreArtifactsInput,
): Promise<CollectedArtifacts> {
  const references: ArtifactReference[] = [];
  const diagnostics: ArtifactDiagnostic[] = [];

  for (const artifact of input.artifacts) {
    const sanitized = sanitizeArtifact(artifact, input.redactor);
    if (sanitized.kind === "refused") {
      diagnostics.push({ path: artifact.path, reason: sanitized.reason });
      continue;
    }
    references.push(await input.store.store(input.scope, sanitized.artifact));
  }

  return { references, diagnostics };
}

export interface CollectWorkspaceArtifactsInput extends Omit<
  StoreArtifactsInput,
  "artifacts"
> {
  execution: Pick<ExecutionEnvironment, "collectArtifacts">;
  environment: EnvironmentHandle;
  paths: ReadonlyArray<string>;
}

export async function collectWorkspaceArtifacts(
  input: CollectWorkspaceArtifactsInput,
): Promise<CollectedArtifacts> {
  const references: ArtifactReference[] = [];
  const diagnostics: ArtifactDiagnostic[] = [];

  for (const path of input.paths) {
    let collected: Artifact[];
    try {
      collected = await input.execution.collectArtifacts(input.environment, [
        path,
      ]);
    } catch {
      diagnostics.push({ path, reason: "collection_failed" });
      continue;
    }

    const stored = await storeArtifacts({
      artifacts: collected,
      scope: input.scope,
      store: input.store,
      redactor: input.redactor,
    });
    references.push(...stored.references);
    diagnostics.push(...stored.diagnostics);
  }

  return { references, diagnostics };
}
