import {
  SandboxResourceLimitsError,
  assertSandboxResourceRequest,
} from "./sandbox_resources.js";
import { describe, expect, it } from "vitest";

describe("assertSandboxResourceRequest", () => {
  it("accepts positive finite limits", () => {
    expect(() =>
      assertSandboxResourceRequest({ cpuCores: 0.5, memoryMb: 512, diskMb: 1 }),
    ).not.toThrow();
  });

  it("fails closed on non-positive or non-finite values", () => {
    for (const request of [
      { cpuCores: 0, memoryMb: 1024, diskMb: 1024 },
      { cpuCores: 1, memoryMb: -1, diskMb: 1024 },
      { cpuCores: 1, memoryMb: 1024, diskMb: Number.NaN },
    ]) {
      expect(() => assertSandboxResourceRequest(request)).toThrow(
        SandboxResourceLimitsError,
      );
    }
  });

  it("reports the offending field and reason", () => {
    try {
      assertSandboxResourceRequest({
        cpuCores: 1,
        memoryMb: 1024,
        diskMb: Number.POSITIVE_INFINITY,
      });
      throw new Error("expected assertSandboxResourceRequest to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(SandboxResourceLimitsError);
      expect((error as SandboxResourceLimitsError).field).toBe(
        "execution.resourceLimits.diskMb",
      );
      expect((error as SandboxResourceLimitsError).reason).toBe(
        "invalid_value",
      );
    }
  });
});
