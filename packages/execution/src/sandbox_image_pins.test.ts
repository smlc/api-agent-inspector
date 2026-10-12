import type { ImmutableVersionPin } from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import {
  parseGoVersion,
  sandboxRuntimeMatchesPin,
} from "./sandbox_image_pins.js";

const runtimePin: ImmutableVersionPin = {
  displayValue: "go1.24",
  immutableRef: "runtime:go1.24",
  digest: `sha256:${"a".repeat(64)}`,
  source: "fixture registry",
  owner: "fixture owner",
};

describe("parseGoVersion", () => {
  it("extracts the toolchain from go version output", () => {
    expect(parseGoVersion("go version go1.24.0 linux/amd64")).toBe("go1.24.0");
    expect(parseGoVersion("go1.24.3")).toBe("go1.24.3");
  });

  it("returns undefined when no toolchain is present", () => {
    expect(parseGoVersion("command not found")).toBeUndefined();
  });
});

describe("sandboxRuntimeMatchesPin", () => {
  it("matches an installed patch version against the manifest pin", () => {
    expect(sandboxRuntimeMatchesPin("go1.24.0", runtimePin)).toBe(true);
    expect(sandboxRuntimeMatchesPin("runtime:go1.24", runtimePin)).toBe(true);
  });

  it("fails closed on a different minor, prefix, or empty runtime", () => {
    expect(sandboxRuntimeMatchesPin("go1.25.0", runtimePin)).toBe(false);
    expect(sandboxRuntimeMatchesPin("go1.240", runtimePin)).toBe(false);
    expect(sandboxRuntimeMatchesPin("", runtimePin)).toBe(false);
  });
});
