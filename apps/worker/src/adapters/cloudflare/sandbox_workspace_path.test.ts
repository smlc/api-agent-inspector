import { normalizeWorkspacePath } from "./sandbox_workspace_path.js";
import { describe, expect, it } from "vitest";

describe("normalizeWorkspacePath", () => {
  it("resolves relative and absolute paths inside the workspace", () => {
    expect(normalizeWorkspacePath("app.ts")).toBe("/workspace/app.ts");
    expect(normalizeWorkspacePath("/workspace/src/./a/../b.ts")).toBe(
      "/workspace/src/b.ts",
    );
  });

  it("rejects paths that escape the workspace", () => {
    for (const path of [
      "../etc/passwd",
      "/etc/passwd",
      "/workspace/../../etc",
      "/workspace/a\0b",
      "",
    ]) {
      expect(() => normalizeWorkspacePath(path)).toThrow();
    }
  });

  it("rejects the workspace root unless the caller allows it", () => {
    expect(() => normalizeWorkspacePath("/workspace")).toThrow(
      "Sandbox path is outside the workspace",
    );
    expect(normalizeWorkspacePath("/workspace", true)).toBe("/workspace");
  });
});
