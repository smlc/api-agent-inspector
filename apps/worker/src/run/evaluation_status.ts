import type { EvaluationStatus } from "@api-agent-inspector/shared";

export function deriveEvaluationStatus(
  runStatuses: readonly string[],
): EvaluationStatus {
  if (runStatuses.length === 0) {
    return "queued";
  }

  if (runStatuses.some((status) => status === "grading")) {
    return "grading";
  }

  if (runStatuses.some((status) => status === "running")) {
    return "running";
  }

  if (
    runStatuses.some(
      (status) => status === "provisioning" || status === "claimed",
    )
  ) {
    return "provisioning";
  }

  if (runStatuses.some((status) => status === "queued")) {
    return "queued";
  }

  if (runStatuses.some((status) => status === "failed")) {
    return "failed";
  }

  if (runStatuses.some((status) => status === "timed_out")) {
    return "timed_out";
  }

  if (runStatuses.some((status) => status === "cancelled")) {
    return "cancelled";
  }

  return "completed";
}
