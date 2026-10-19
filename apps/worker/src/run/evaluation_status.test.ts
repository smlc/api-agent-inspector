import { describe, expect, it } from "vitest";
import { deriveEvaluationStatus } from "./evaluation_status.js";

describe("deriveEvaluationStatus", () => {
  it("stays queued while every run is queued or none exist", () => {
    expect(deriveEvaluationStatus([])).toBe("queued");
    expect(deriveEvaluationStatus(["queued", "queued"])).toBe("queued");
  });

  it("reports the furthest active phase across runs", () => {
    expect(deriveEvaluationStatus(["claimed", "queued"])).toBe("provisioning");
    expect(deriveEvaluationStatus(["provisioning", "queued"])).toBe(
      "provisioning",
    );
    expect(deriveEvaluationStatus(["provisioning", "running"])).toBe("running");
    expect(deriveEvaluationStatus(["running", "grading"])).toBe("grading");
  });

  it("waits for queued runs when no run is active", () => {
    expect(deriveEvaluationStatus(["completed", "queued"])).toBe("queued");
  });

  it("completes only when every run finished successfully", () => {
    expect(deriveEvaluationStatus(["completed", "completed"])).toBe(
      "completed",
    );
    expect(deriveEvaluationStatus(["completed", "skipped"])).toBe("completed");
  });

  it("reports the most severe terminal outcome", () => {
    expect(deriveEvaluationStatus(["completed", "failed"])).toBe("failed");
    expect(deriveEvaluationStatus(["failed", "timed_out"])).toBe("failed");
    expect(deriveEvaluationStatus(["completed", "timed_out"])).toBe(
      "timed_out",
    );
    expect(deriveEvaluationStatus(["completed", "cancelled"])).toBe(
      "cancelled",
    );
  });
});
