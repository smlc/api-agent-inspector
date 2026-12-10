import type {
  EnvironmentHandle,
  EnvironmentManifest,
} from "@api-agent-inspector/execution";
import type {
  EvaluationTargetConfiguration,
  ImmutableVersionPin,
} from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import {
  EnvironmentMaterializationError,
  defaultSetupCommandTimeoutMs,
  materializeEnvironment,
} from "./environment_materializer.js";
import { InMemoryExecutionEnvironment } from "./testing/in_memory_execution_environment.js";

const handle: EnvironmentHandle = { id: "materializer-env" };
const digest = `sha256:${"a".repeat(64)}`;

function pin(displayValue: string): ImmutableVersionPin {
  return {
    displayValue,
    immutableRef: `${displayValue}:immutable`,
    digest,
    source: "fixture",
    owner: "fixture",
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
    resourceLimits: { cpuCores: 1, memoryMb: 512, diskMb: 1024 },
    networkPolicy: { allowInternet: false, allowedHosts: ["api.example.test"] },
  },
};

interface ManifestOverrides {
  repository?: EnvironmentManifest["repository"];
  instructionsPath?: string;
  scenario?: string;
  setupCommands?: string[];
}

function manifest(overrides: ManifestOverrides = {}): EnvironmentManifest {
  return {
    target,
    agentId: "codex",
    repository: overrides.repository ?? {
      kind: "empty",
      workingDirectory: "/workspace",
    },
    task: {
      scenario: overrides.scenario ?? "Implement the resource API",
      instructionsPath: overrides.instructionsPath ?? "/workspace/TASK.md",
      setupCommands: overrides.setupCommands ?? [],
      testCommands: ["go test ./..."],
    },
    nonSecretEnvironmentVariableNames: [],
    cleanup: {
      destroyOn: ["success", "failure", "timeout", "cancellation", "retry"],
      artifactPaths: [],
    },
  };
}

async function materialize(
  execution: InMemoryExecutionEnvironment,
  overrides: ManifestOverrides = {},
) {
  return materializeEnvironment({
    execution,
    environment: handle,
    manifest: manifest(overrides),
  });
}

describe("materializeEnvironment", () => {
  it("writes repository files then the rendered instructions, in order", async () => {
    const execution = new InMemoryExecutionEnvironment();

    const result = await materialize(execution, {
      repository: {
        kind: "inline",
        workingDirectory: "/workspace",
        files: [
          { path: "go.mod", content: "module example.com/app" },
          { path: "pkg/server.go", content: "package pkg" },
        ],
      },
      scenario: "Do the thing",
    });

    expect(execution.writes.map((write) => write.path)).toEqual([
      "/workspace/go.mod",
      "/workspace/pkg/server.go",
      "/workspace/TASK.md",
    ]);
    expect(execution.writes[2]?.content).toBe("Do the thing");
    expect(result.instructionsPath).toBe("/workspace/TASK.md");
    expect(result.workingDirectory).toBe("/workspace");
    expect(result.writtenPaths).toEqual([
      "/workspace/go.mod",
      "/workspace/pkg/server.go",
      "/workspace/TASK.md",
    ]);
  });

  it("runs setup commands in declared order and captures their output", async () => {
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = (command) => ({
      exitCode: 0,
      stdout: `ran ${command}`,
      stderr: "",
      durationMs: 2,
    });

    const result = await materialize(execution, {
      setupCommands: ["go mod tidy", "go build ./..."],
    });

    expect(execution.execs.map((exec) => exec.command)).toEqual([
      "go mod tidy",
      "go build ./...",
    ]);
    expect(execution.execs[0]?.options).toMatchObject({
      cwd: "/workspace",
      timeoutMs: defaultSetupCommandTimeoutMs,
    });
    expect(result.setupCommands).toEqual([
      {
        command: "go mod tidy",
        exitCode: 0,
        stdout: "ran go mod tidy",
        stderr: "",
        durationMs: 2,
      },
      {
        command: "go build ./...",
        exitCode: 0,
        stdout: "ran go build ./...",
        stderr: "",
        durationMs: 2,
      },
    ]);
  });

  it("stops at the first failing setup command and records the redacted failure", async () => {
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = (command) =>
      command === "go build ./..."
        ? {
            exitCode: 1,
            stdout: "",
            stderr: "build failed token=abcdef123",
            durationMs: 3,
          }
        : { exitCode: 0, stdout: "", stderr: "", durationMs: 1 };

    const error = await materialize(execution, {
      setupCommands: ["go mod tidy", "go build ./...", "go test ./..."],
    }).catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(EnvironmentMaterializationError);
    expect(error).toMatchObject({
      category: "setup_command_failed",
    });
    expect((error as EnvironmentMaterializationError).detail).toBe(
      "setupCommands[1] exited with 1: build failed token=[REDACTED]",
    );
    expect(execution.execs.map((exec) => exec.command)).toEqual([
      "go mod tidy",
      "go build ./...",
    ]);
    expect((error as EnvironmentMaterializationError).setupCommands).toEqual([
      {
        command: "go mod tidy",
        exitCode: 0,
        stdout: "",
        stderr: "",
        durationMs: 1,
      },
      {
        command: "go build ./...",
        exitCode: 1,
        stdout: "",
        stderr: "build failed token=[REDACTED]",
        durationMs: 3,
      },
    ]);
  });

  it("carries completed setup records when a later exec throws", async () => {
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = (command) => {
      if (command === "go build ./...") {
        throw new Error("exec timeout");
      }
      return { exitCode: 0, stdout: "", stderr: "", durationMs: 1 };
    };

    const error = await materialize(execution, {
      setupCommands: ["go mod tidy", "go build ./..."],
    }).catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(Error);
    expect((error as { setupCommands: unknown }).setupCommands).toEqual([
      {
        command: "go mod tidy",
        exitCode: 0,
        stdout: "",
        stderr: "",
        durationMs: 1,
      },
    ]);
  });

  it("never records the setup command text in the failure detail", async () => {
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = () => ({
      exitCode: 1,
      stdout: "",
      stderr: "",
      durationMs: 1,
    });

    const error = await materialize(execution, {
      setupCommands: [
        "git clone https://user:supersecret@example.test/repo.git",
      ],
    }).catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(EnvironmentMaterializationError);
    const detail = (error as EnvironmentMaterializationError).detail ?? "";
    expect(detail).toBe("setupCommands[0] exited with 1: no output");
    expect(detail).not.toContain("supersecret");
    expect(detail).not.toContain("git clone");
  });

  it("redacts credentials from captured setup output", async () => {
    const execution = new InMemoryExecutionEnvironment();
    execution.execOutcome = () => ({
      exitCode: 0,
      stdout: "API_KEY=supersecretvalue",
      stderr: "",
      durationMs: 1,
    });

    const result = await materialize(execution, {
      setupCommands: ["env"],
    });

    expect(result.setupCommands[0]?.stdout).toBe("API_KEY=[REDACTED]");
  });

  it("rejects an instructions path outside the working directory", async () => {
    const execution = new InMemoryExecutionEnvironment();

    await expect(
      materialize(execution, { instructionsPath: "/etc/passwd" }),
    ).rejects.toMatchObject({ category: "invalid_path" });
    expect(execution.writes).toEqual([]);
  });

  it("rejects a repository file that escapes the workspace", async () => {
    const execution = new InMemoryExecutionEnvironment();

    await expect(
      materialize(execution, {
        repository: {
          kind: "inline",
          workingDirectory: "/workspace",
          files: [{ path: "../escape.go", content: "package main" }],
        },
      }),
    ).rejects.toMatchObject({ category: "invalid_path" });
    expect(execution.writes).toEqual([]);
  });

  it("rejects paths that escape or misname the workspace", async () => {
    const rejections: Array<{ name: string; overrides: ManifestOverrides }> = [
      {
        name: "absolute path outside the base",
        overrides: { instructionsPath: "/etc/passwd" },
      },
      {
        name: "traversal above the base",
        overrides: { instructionsPath: "/workspace/../etc/passwd" },
      },
      {
        name: "path equal to the base",
        overrides: { instructionsPath: "/workspace" },
      },
      {
        name: "dot path",
        overrides: { instructionsPath: "/workspace/." },
      },
      {
        name: "null byte",
        overrides: { instructionsPath: "/workspace/a\0b" },
      },
      {
        name: "relative working directory",
        overrides: {
          repository: { kind: "empty", workingDirectory: "workspace" },
        },
      },
    ];

    for (const { name, overrides } of rejections) {
      const execution = new InMemoryExecutionEnvironment();
      await expect(
        materialize(execution, overrides),
        name,
      ).rejects.toMatchObject({ category: "invalid_path" });
      expect(execution.writes, name).toEqual([]);
    }
  });

  it("canonicalizes redundant separators inside the workspace", async () => {
    const execution = new InMemoryExecutionEnvironment();

    const result = await materialize(execution, {
      repository: {
        kind: "inline",
        workingDirectory: "/workspace/",
        files: [
          { path: "pkg//server.go", content: "package pkg" },
          { path: "nested/../go.mod", content: "module example.com/app" },
        ],
      },
      instructionsPath: "/workspace//TASK.md",
    });

    expect(result.writtenPaths).toEqual([
      "/workspace/pkg/server.go",
      "/workspace/go.mod",
      "/workspace/TASK.md",
    ]);
  });
});
