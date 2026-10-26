export interface SandboxResourceRequest {
  cpuCores: number;
  memoryMb: number;
  diskMb: number;
}

export class SandboxResourceLimitsError extends Error {
  constructor(
    readonly field: string,
    readonly reason: "invalid_value" | "exceeds_supported_capacity",
  ) {
    super(`Unsupported sandbox resource limits: ${field} ${reason}`);
    this.name = "SandboxResourceLimitsError";
  }
}

const requestFields = ["cpuCores", "memoryMb", "diskMb"] as const;

export function assertSandboxResourceRequest(
  request: SandboxResourceRequest,
): void {
  for (const field of requestFields) {
    const value = request[field];
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
      throw new SandboxResourceLimitsError(
        `execution.resourceLimits.${field}`,
        "invalid_value",
      );
    }
  }
}
