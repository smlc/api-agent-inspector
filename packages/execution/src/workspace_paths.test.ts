import { describe, expect, it } from "vitest";
import {
  WorkspacePathError,
  resolveWorkingDirectory,
  resolveWorkspacePath,
} from "./workspace_paths.js";

describe("workspace paths", () => {
  it("normalizes the working directory", () => {
    expect(resolveWorkingDirectory("/workspace/./app/")).toBe("/workspace/app");
  });

  it("rejects a relative or root working directory", () => {
    expect(() => resolveWorkingDirectory("workspace")).toThrow(
      "working directory must be an absolute path",
    );
    expect(() => resolveWorkingDirectory("/")).toThrow(
      "working directory must not be the filesystem root",
    );
  });

  it("resolves relative and absolute paths inside the workspace", () => {
    expect(resolveWorkspacePath("/workspace/app", "docs/../TASK.md")).toBe(
      "/workspace/app/TASK.md",
    );
    expect(resolveWorkspacePath("/workspace/app", "/workspace/app/x.go")).toBe(
      "/workspace/app/x.go",
    );
  });

  it("rejects paths that escape the workspace", () => {
    expect(() => resolveWorkspacePath("/workspace/app", "../secret")).toThrow(
      WorkspacePathError,
    );
    expect(() => resolveWorkspacePath("/workspace/app", "/etc/passwd")).toThrow(
      "path is outside the workspace",
    );
    expect(() => resolveWorkspacePath("/workspace/app", "")).toThrow(
      "path is empty or contains a null byte",
    );
  });
});
