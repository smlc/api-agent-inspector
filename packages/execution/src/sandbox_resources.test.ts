import {
  SANDBOX_CONTAINER_INSTANCE,
  SANDBOX_INSTANCE_CAPACITIES,
  SANDBOX_INSTANCE_TYPES,
  SandboxResourceLimitsError,
  resolveSandboxInstanceType,
} from "./sandbox_resources.js";
import { describe, expect, it } from "vitest";

const resolve = (request: {
  cpuCores: number;
  memoryMb: number;
  diskMb: number;
}) => resolveSandboxInstanceType(request);

describe("resolveSandboxInstanceType", () => {
  it("models the Cloudflare instance ladder in ascending capacity", () => {
    expect(SANDBOX_INSTANCE_TYPES).toEqual([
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
    expect(resolve({ cpuCores: 0.5, memoryMb: 4096, diskMb: 8192 })).toBe(
      "standard-1",
    );
    expect(resolve({ cpuCores: 1, memoryMb: 512, diskMb: 1024 })).toBe(
      "standard-2",
    );
    expect(resolve({ cpuCores: 2, memoryMb: 1024, diskMb: 2048 })).toBe(
      "standard-3",
    );
    expect(resolve({ cpuCores: 4, memoryMb: 12288, diskMb: 20480 })).toBe(
      "standard-4",
    );
  });

  it("never drops below the instance that holds the workspace image", () => {
    expect(resolve({ cpuCores: 0.0625, memoryMb: 128, diskMb: 512 })).toBe(
      SANDBOX_CONTAINER_INSTANCE,
    );
    expect(SANDBOX_CONTAINER_INSTANCE).toBe("standard-1");
  });

  it("fails closed when the request exceeds the largest instance", () => {
    expect(() =>
      resolve({ cpuCores: 8, memoryMb: 1024, diskMb: 1024 }),
    ).toThrow(SandboxResourceLimitsError);
    expect(() =>
      resolve({ cpuCores: 1, memoryMb: 65536, diskMb: 1024 }),
    ).toThrow(SandboxResourceLimitsError);
    expect(() =>
      resolve({ cpuCores: 1, memoryMb: 1024, diskMb: 81920 }),
    ).toThrow(SandboxResourceLimitsError);
  });

  it("fails closed on non-positive or non-finite values", () => {
    for (const request of [
      { cpuCores: 0, memoryMb: 1024, diskMb: 1024 },
      { cpuCores: 1, memoryMb: -1, diskMb: 1024 },
      { cpuCores: 1, memoryMb: 1024, diskMb: Number.NaN },
    ]) {
      expect(() => resolve(request)).toThrow(SandboxResourceLimitsError);
    }
  });

  it("reports the offending field and reason", () => {
    try {
      resolve({
        cpuCores: 1,
        memoryMb: 1024,
        diskMb: Number.POSITIVE_INFINITY,
      });
      throw new Error("expected resolveSandboxInstanceType to throw");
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
