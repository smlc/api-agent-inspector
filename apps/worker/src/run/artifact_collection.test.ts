import { describe, expect, it, vi } from "vitest";
import type {
  Artifact,
  EnvironmentHandle,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import { RecordingArtifactStore } from "../testing/recording_artifact_store.js";
import { AttemptRedactor } from "./attempt_redactor.js";
import {
  collectWorkspaceArtifacts,
  leaseFencedArtifactStore,
  storeArtifacts,
} from "./artifact_collection.js";

const scope = {
  tenantId: "tenant",
  evaluationId: "eval_1",
  runId: "run_1",
  attempt: 1,
};
const environment: EnvironmentHandle = { id: "env" };
const encoder = new TextEncoder();

function executionReturning(files: Record<string, Uint8Array>) {
  return {
    collectArtifacts: vi.fn(
      async (_environment: EnvironmentHandle, paths: ReadonlyArray<string>) =>
        paths.map((path): Artifact => {
          const content = files[path];
          if (content === undefined) {
            throw new Error(`Missing file: ${path}`);
          }
          return { path, content, contentType: "application/octet-stream" };
        }),
    ),
  } as Pick<ExecutionEnvironment, "collectArtifacts">;
}

function fencedRecording(leaseHeld: () => boolean = () => true) {
  const recording = new RecordingArtifactStore();
  return {
    recording,
    store: leaseFencedArtifactStore(recording, leaseHeld),
  };
}

describe("collectWorkspaceArtifacts", () => {
  it("collects each path on its own so one missing file does not drop the rest", async () => {
    const { store } = fencedRecording();
    const execution = executionReturning({
      "/workspace/a.go": encoder.encode("package a"),
      "/workspace/c.go": encoder.encode("package c"),
    });

    const collected = await collectWorkspaceArtifacts({
      execution,
      environment,
      paths: ["/workspace/a.go", "/workspace/missing.go", "/workspace/c.go"],
      scope,
      store,
      redactor: new AttemptRedactor(),
    });

    expect(collected.references.map((reference) => reference.key)).toEqual([
      "tenant/eval_1/run_1/attempt-1/workspace/a.go",
      "tenant/eval_1/run_1/attempt-1/workspace/c.go",
    ]);
    expect(collected.diagnostics).toEqual([
      { path: "/workspace/missing.go", reason: "collection_failed" },
    ]);
    expect(execution.collectArtifacts).toHaveBeenCalledTimes(3);
  });

  it("records refusals as diagnostics without storing the refused file", async () => {
    const { recording, store } = fencedRecording();
    const collected = await collectWorkspaceArtifacts({
      execution: executionReturning({
        "/workspace/logo.png": new Uint8Array([0x89, 0x00, 0x50]),
      }),
      environment,
      paths: ["/workspace/logo.png"],
      scope,
      store,
      redactor: new AttemptRedactor(),
    });

    expect(collected.references).toEqual([]);
    expect(collected.diagnostics).toEqual([
      { path: "/workspace/logo.png", reason: "binary_not_sanitizable" },
    ]);
    expect(recording.stored).toEqual([]);
  });

  it("lets storage failures propagate so the attempt can fail as infrastructure", async () => {
    const { recording, store } = fencedRecording();
    recording.failStore = new Error("r2 unavailable");

    await expect(
      storeArtifacts({ scope, store, redactor: new AttemptRedactor() }, [
        {
          path: "logs/agent-stdout.log",
          content: encoder.encode("ok"),
          contentType: "text/plain",
        },
      ]),
    ).rejects.toThrow("r2 unavailable");
  });
});

describe("leaseFencedArtifactStore", () => {
  const log = {
    path: "logs/agent-stdout.log",
    content: encoder.encode("ok"),
    contentType: "text/plain",
    redaction: "none" as const,
  };

  it("writes through while the attempt holds its lease", async () => {
    const { recording, store } = fencedRecording(() => true);

    await expect(store.store(scope, log)).resolves.toMatchObject({
      key: "tenant/eval_1/run_1/attempt-1/logs/agent-stdout.log",
    });
    expect(recording.stored).toHaveLength(1);
  });

  it("refuses writes once the attempt has lost its lease", async () => {
    let leaseHeld = true;
    const { recording, store } = fencedRecording(() => leaseHeld);
    leaseHeld = false;

    await expect(store.store(scope, log)).rejects.toThrow("lease");
    expect(recording.stored).toEqual([]);
  });
});
