import { SandboxResourceLimitsError } from "@api-agent-inspector/execution";
import {
  SANDBOX_CONTAINER_INSTANCE,
  SANDBOX_INSTANCE_CAPACITIES,
  resolveSandboxInstanceType,
} from "./sandbox_instance.js";
import { describe, expect, it } from "vitest";

describe("resolveSandboxInstanceType", () => {
  it("models the Cloudflare instance ladder in ascending capacity", () => {
    expect(
      SANDBOX_INSTANCE_CAPACITIES.map((instance) => instance.type),
    ).toEqual([
      "lite",
      "basic",
      "standard-1",
      "standard-2",
      "standard-3",
      "standard-4",
    ]);
    for (
      let index = 1;
      index < SANDBOX_INSTANCE_CAPACITIES.length;
      index += 1
    ) {
      const previous = SANDBOX_INSTANCE_CAPACITIES[index - 1]!;
      const current = SANDBOX_INSTANCE_CAPACITIES[index]!;
      expect(current.vcpu).toBeGreaterThan(previous.vcpu);
      expect(current.memoryMb).toBeGreaterThan(previous.memoryMb);
      expect(current.diskMb).toBeGreaterThan(previous.diskMb);
    }
  });

  it("picks the smallest instance that meets every requested limit", () => {
    expect(
      resolveSandboxInstanceType({
        cpuCores: 0.5,
        memoryMb: 4096,
        diskMb: 8192,
      }),
    ).toBe("standard-1");
    expect(
      resolveSandboxInstanceType({ cpuCores: 1, memoryMb: 512, diskMb: 1024 }),
    ).toBe("standard-2");
    expect(
      resolveSandboxInstanceType({ cpuCores: 2, memoryMb: 1024, diskMb: 2048 }),
    ).toBe("standard-3");
    expect(
      resolveSandboxInstanceType({
        cpuCores: 4,
        memoryMb: 12288,
        diskMb: 20480,
      }),
    ).toBe("standard-4");
  });

  it("never drops below the instance that holds the workspace image", () => {
    expect(
      resolveSandboxInstanceType({
        cpuCores: 0.0625,
        memoryMb: 128,
        diskMb: 512,
      }),
    ).toBe(SANDBOX_CONTAINER_INSTANCE);
    expect(SANDBOX_CONTAINER_INSTANCE).toBe("standard-1");
  });

  it("fails closed when the request exceeds the largest instance", () => {
    expect(() =>
      resolveSandboxInstanceType({ cpuCores: 8, memoryMb: 1024, diskMb: 1024 }),
    ).toThrow(SandboxResourceLimitsError);
    expect(() =>
      resolveSandboxInstanceType({
        cpuCores: 1,
        memoryMb: 65536,
        diskMb: 1024,
      }),
    ).toThrow(SandboxResourceLimitsError);
    expect(() =>
      resolveSandboxInstanceType({
        cpuCores: 1,
        memoryMb: 1024,
        diskMb: 81920,
      }),
    ).toThrow(SandboxResourceLimitsError);
  });

  it("fails closed on non-positive or non-finite values", () => {
    expect(() =>
      resolveSandboxInstanceType({ cpuCores: 0, memoryMb: 1024, diskMb: 1024 }),
    ).toThrow(SandboxResourceLimitsError);
  });
});
