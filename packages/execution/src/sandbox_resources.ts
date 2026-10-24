export const SANDBOX_INSTANCE_TYPES = [
  "lite",
  "basic",
  "standard-1",
  "standard-2",
  "standard-3",
  "standard-4",
] as const;

export type SandboxInstanceType = (typeof SANDBOX_INSTANCE_TYPES)[number];

export interface SandboxInstanceCapacity {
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
 * smallest instance type that can run it. Resolved limits never go below it.
 */
export const SANDBOX_CONTAINER_INSTANCE: SandboxInstanceType = "standard-1";

export interface SandboxResourceRequest {
  cpuCores: number;
  memoryMb: number;
  diskMb: number;
}

export class SandboxResourceLimitsError extends Error {
  constructor(
    readonly field: string,
    readonly reason: "invalid_value" | "exceeds_supported_instance",
  ) {
    super(`Unsupported sandbox resource limits: ${field} ${reason}`);
    this.name = "SandboxResourceLimitsError";
  }
}

const instanceIndex = (type: SandboxInstanceType): number =>
  SANDBOX_INSTANCE_TYPES.indexOf(type);

function requirePositive(
  request: SandboxResourceRequest,
  field: keyof SandboxResourceRequest,
) {
  const value = request[field];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new SandboxResourceLimitsError(
      `execution.resourceLimits.${field}`,
      "invalid_value",
    );
  }
}

/**
 * Maps a run's resource limits to the smallest supported Container instance that
 * meets every requested limit. Requests above `standard-4` fail closed.
 */
export function resolveSandboxInstanceType(
  request: SandboxResourceRequest,
): SandboxInstanceType {
  requirePositive(request, "cpuCores");
  requirePositive(request, "memoryMb");
  requirePositive(request, "diskMb");

  const candidate = SANDBOX_INSTANCE_CAPACITIES.find(
    (instance) =>
      instance.vcpu >= request.cpuCores &&
      instance.memoryMb >= request.memoryMb &&
      instance.diskMb >= request.diskMb,
  );

  if (candidate === undefined) {
    throw new SandboxResourceLimitsError(
      "execution.resourceLimits",
      "exceeds_supported_instance",
    );
  }

  return instanceIndex(candidate.type) <
    instanceIndex(SANDBOX_CONTAINER_INSTANCE)
    ? SANDBOX_CONTAINER_INSTANCE
    : candidate.type;
}
