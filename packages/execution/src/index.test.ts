import type {
  EvaluationTargetConfiguration,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import {
  isEnvironmentManifest,
  normalizeEnvironmentManifest,
  serializeEnvironmentManifest,
  validateEnvironmentManifest,
} from "./index.js";
import type { EnvironmentManifest } from "./index.js";

const digest = `sha256:${"a".repeat(64)}`;

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `${displayValue}:immutable`,
    digest,
    source: "fixture registry",
    owner: "fixture owner",
  };
}

const target: EvaluationTargetConfiguration = {
  api: pin("api"),
  documentation: pin("docs"),
  sdk: { packageName: "acme-sdk", version: pin("sdk") },
  task: { key: "core.create-resource", definition: pin("task") },
  grader: { id: "builtin.api-readiness", version: pin("grader") },
  execution: {
    runtime: pin("go1.24"),
    timeoutMs: 300000,
    resourceLimits: { cpuCores: 2, memoryMb: 1024, diskMb: 2048 },
    networkPolicy: { allowInternet: false, allowedHosts: ["api.example.com"] },
  },
};

const manifest: EnvironmentManifest = {
  target,
  agentId: "codex",
  repository: { kind: "empty", workingDirectory: " /workspace " },
  task: {
    scenario: " Build a resource API ",
    instructionsPath: " /workspace/TASK.md ",
    setupCommands: [" go mod init example.com/app "],
    testCommands: [" go test ./... "],
  },
  nonSecretEnvironmentVariableNames: [" ZETA_MODE ", "API_BASE_URL"],
  cleanup: {
    destroyOn: ["retry", "success", "failure", "timeout", "cancellation"],
    artifactPaths: [" /workspace/evidence ", "/workspace/repository.tar"],
  },
};

describe("environment manifest", () => {
  it("validates a complete manifest", () => {
    expect(validateEnvironmentManifest(manifest)).toEqual([]);
    expect(isEnvironmentManifest(manifest)).toBe(true);
  });

  it("requires safe paths, complete cleanup, and names without values", () => {
    const issues = validateEnvironmentManifest({
      ...manifest,
      repository: { kind: "git", workingDirectory: "/workspace/../tmp" },
      nonSecretEnvironmentVariableNames: ["API_KEY=secret"],
      cleanup: {
        ...manifest.cleanup,
        destroyOn: ["success"],
      },
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "repository.kind",
          message: "must be empty or inline",
        },
        {
          field: "repository.workingDirectory",
          message: "must be an absolute path without parent traversal",
        },
        {
          field: "nonSecretEnvironmentVariableNames[0]",
          message: "must contain a name only, not a value",
        },
        { field: "cleanup.destroyOn", message: "must include failure" },
        { field: "cleanup.destroyOn", message: "must include timeout" },
      ]),
    );
  });

  it("normalizes manifest ordering and serializes it deterministically", () => {
    const normalized = normalizeEnvironmentManifest(manifest);

    expect(normalized.repository.workingDirectory).toBe("/workspace");
    expect(normalized.nonSecretEnvironmentVariableNames).toEqual([
      "API_BASE_URL",
      "ZETA_MODE",
    ]);
    expect(normalized.cleanup.destroyOn).toEqual([
      "success",
      "failure",
      "timeout",
      "cancellation",
      "retry",
    ]);
    expect(serializeEnvironmentManifest(manifest)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("accepts and normalizes inline repository files", () => {
    const inlineManifest: EnvironmentManifest = {
      ...manifest,
      repository: {
        kind: "inline",
        workingDirectory: "/workspace",
        files: [
          { path: " server.go ", content: "package main" },
          { path: "go.mod", content: "module example.com/app" },
        ],
      },
    };

    expect(validateEnvironmentManifest(inlineManifest)).toEqual([]);
    expect(isEnvironmentManifest(inlineManifest)).toBe(true);
    expect(normalizeEnvironmentManifest(inlineManifest).repository).toEqual({
      kind: "inline",
      workingDirectory: "/workspace",
      files: [
        { path: "go.mod", content: "module example.com/app" },
        { path: "server.go", content: "package main" },
      ],
    });
  });

  it("rejects repository files that escape the workspace", () => {
    const issues = validateEnvironmentManifest({
      ...manifest,
      repository: {
        kind: "inline",
        workingDirectory: "/workspace",
        files: [
          { path: "/etc/passwd", content: "x" },
          { path: "../outside.go", content: "x" },
          { path: "dup.go", content: "x" },
          { path: "dup.go", content: "y" },
        ],
      },
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        {
          field: "repository.files[0].path",
          message: "must be a relative path without parent traversal",
        },
        {
          field: "repository.files[1].path",
          message: "must be a relative path without parent traversal",
        },
        { field: "repository.files[3].path", message: "must be unique" },
      ]),
    );
  });
});
