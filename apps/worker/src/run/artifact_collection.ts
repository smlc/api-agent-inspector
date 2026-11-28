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

declare const fencedArtifactStore: unique symbol;

export type FencedArtifactStore = ArtifactStore & {
  readonly [fencedArtifactStore]: true;
};

export interface CollectedArtifacts {
  references: ArtifactReference[];
  diagnostics: ArtifactDiagnostic[];
}

export interface ArtifactSink {
  scope: ArtifactScope;
  store: FencedArtifactStore;
  redactor: AttemptRedactor;
}

export interface WorkspaceArtifacts extends ArtifactSink {
  execution: Pick<ExecutionEnvironment, "collectArtifacts">;
  environment: EnvironmentHandle;
  paths: ReadonlyArray<string>;
}

export function leaseFencedArtifactStore(
  store: ArtifactStore,
  leaseHeld: () => boolean,
): FencedArtifactStore {
  return {
    async store(scope, artifact) {
      if (!leaseHeld()) {
        throw new Error("artifact write refused: the attempt lost its lease");
      }
      return store.store(scope, artifact);
    },
  } as FencedArtifactStore;
}

export async function storeArtifacts(
  sink: ArtifactSink,
  artifacts: ReadonlyArray<Artifact>,
): Promise<CollectedArtifacts> {
  const references: ArtifactReference[] = [];
  const diagnostics: ArtifactDiagnostic[] = [];

  for (const artifact of artifacts) {
    const sanitized = sanitizeArtifact(artifact, sink.redactor);
    if (sanitized.kind === "refused") {
      diagnostics.push({ path: artifact.path, reason: sanitized.reason });
      continue;
    }
    references.push(await sink.store.store(sink.scope, sanitized.artifact));
  }

  return { references, diagnostics };
}

export async function collectWorkspaceArtifacts(
  workspace: WorkspaceArtifacts,
): Promise<CollectedArtifacts> {
  const references: ArtifactReference[] = [];
  const diagnostics: ArtifactDiagnostic[] = [];

  for (const path of workspace.paths) {
    let collected: Artifact[];
    try {
      collected = await workspace.execution.collectArtifacts(
        workspace.environment,
        [path],
      );
    } catch {
      diagnostics.push({ path, reason: "collection_failed" });
      continue;
    }

    const stored = await storeArtifacts(workspace, collected);
    references.push(...stored.references);
    diagnostics.push(...stored.diagnostics);
  }

  return { references, diagnostics };
}
