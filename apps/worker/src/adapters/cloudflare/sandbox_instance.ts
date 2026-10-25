import {
  SandboxResourceLimitsError,
  assertSandboxResourceRequest,
} from "@api-agent-inspector/execution";
import type { SandboxResourceRequest } from "@api-agent-inspector/execution";

export type SandboxInstanceType =
  "lite" | "basic" | "standard-1" | "standard-2" | "standard-3" | "standard-4";

interface SandboxInstanceCapacity {
  type: SandboxInstanceType;
  vcpu: number;
  memoryMb: number;
  diskMb: number;
}

/**
 * Cloudflare Container instance types, smallest first.
 * https://developers.cloudflare.com/containers/platform/limits/#instance-types
 */
export const SANDBOX_INSTANCE_CAPACITIES: ReadonlyArray<SandboxInstanceCapacity> =
  [
    { type: "lite", vcpu: 0.0625, memoryMb: 256, diskMb: 2048 },
    { type: "basic", vcpu: 0.25, memoryMb: 1024, diskMb: 4096 },
    { type: "standard-1", vcpu: 0.5, memoryMb: 4096, diskMb: 8192 },
    { type: "standard-2", vcpu: 1, memoryMb: 6144, diskMb: 12288 },
    { type: "standard-3", vcpu: 2, memoryMb: 8192, diskMb: 16384 },
    { type: "standard-4", vcpu: 4, memoryMb: 12288, diskMb: 20480 },
  ];

/**
 * The workspace image is larger than a `lite` disk, so `standard-1` is the
 * smallest instance type that can run it.
 */
export const SANDBOX_CONTAINER_INSTANCE: SandboxInstanceType = "standard-1";

export function resolveSandboxInstanceType(
  request: SandboxResourceRequest,
): SandboxInstanceType {
  assertSandboxResourceRequest(request);

  const floorIndex = SANDBOX_INSTANCE_CAPACITIES.findIndex(
    (instance) => instance.type === SANDBOX_CONTAINER_INSTANCE,
  );
  const candidate = SANDBOX_INSTANCE_CAPACITIES.find(
    (instance, index) =>
      index >= floorIndex &&
      instance.vcpu >= request.cpuCores &&
      instance.memoryMb >= request.memoryMb &&
      instance.diskMb >= request.diskMb,
  );

  if (candidate === undefined) {
    throw new SandboxResourceLimitsError(
      "execution.resourceLimits",
      "exceeds_supported_capacity",
    );
  }

  return candidate.type;
}
