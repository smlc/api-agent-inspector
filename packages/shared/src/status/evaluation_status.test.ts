import { describe, expect, it } from "vitest";
import {
  isEvaluationRunAttemptResult,
  normalizeEvaluationRunAttemptResult,
  serializeEvaluationRunAttemptResult,
  validateEvaluationRunAttemptResult,
} from "./evaluation_status.js";
import type { EvaluationRunAttemptResult } from "./evaluation_status.js";

const observedEvidence = {
  repository: { snapshotDigest: "sha256:abc" },
  runtime: { name: "go", version: "1.24" },
  dependencies: [],
  commands: [{ command: "go test ./...", exitCode: 0, durationMs: 12 }],
  sdkUsage: [],
  apiInteractions: [{ method: "POST", path: "/v1/resources", statusCode: 201 }],
  artifacts: [
    {
      storage: "r2" as const,
      key: "tenant/eval/run/1/server.go",
      contentType: "text/plain",
      size: 128,
      sha256: "ab".repeat(32),
      redaction: "none" as const,
    },
  ],
};

const gradedResult: EvaluationRunAttemptResult = {
  outcome: "completed",
  reason: null,
  failureCategory: null,
  graderId: "builtin.api-readiness",
  graderStatus: "pass",
  graderExplanation: "Resource creation was observed",
  durationMs: 1500,
  evidence: [
    {
      kind: "api_interaction",
      expected: { method: "POST", path: "/v1/resources", statusCode: 201 },
      observed: { method: "POST", path: "/v1/resources", statusCode: 201 },
      artifacts: [],
    },
  ],
  observedEvidence,
};

const skippedResult: EvaluationRunAttemptResult = {
  outcome: "skipped",
  reason: "sandbox_execution_out_of_scope",
  failureCategory: null,
  graderId: null,
  graderStatus: null,
  graderExplanation: null,
  durationMs: null,
  evidence: [],
  observedEvidence: null,
};

describe("EvaluationRunAttemptResult", () => {
  it("accepts graded and non-graded terminal results", () => {
    expect(validateEvaluationRunAttemptResult(gradedResult)).toEqual([]);
    expect(validateEvaluationRunAttemptResult(skippedResult)).toEqual([]);
    expect(isEvaluationRunAttemptResult(gradedResult)).toBe(true);
    expect(isEvaluationRunAttemptResult(skippedResult)).toBe(true);
  });

  it("requires grader fields and observed evidence for graded outcomes", () => {
    const issues = validateEvaluationRunAttemptResult({
      ...gradedResult,
      graderId: null,
      graderStatus: null,
      observedEvidence: null,
    });
    expect(issues.map((issue) => issue.field)).toEqual([
      "graderId",
      "observedEvidence",
    ]);
  });

  it("requires a reason for non-graded outcomes", () => {
    const issues = validateEvaluationRunAttemptResult({
      ...skippedResult,
      reason: null,
    });
    expect(issues).toEqual([
      {
        field: "reason",
        message: "is required for non-graded outcomes",
      },
    ]);
  });

  it("rejects unsupported outcomes and failure categories", () => {
    const issues = validateEvaluationRunAttemptResult({
      ...gradedResult,
      outcome: "exploded",
      failureCategory: "unknown",
    });
    expect(issues.map((issue) => issue.field)).toContain("outcome");
    expect(issues.map((issue) => issue.field)).toContain("failureCategory");
  });

  it("rejects malformed artifact references", () => {
    const issues = validateEvaluationRunAttemptResult({
      ...gradedResult,
      observedEvidence: null,
      graderId: null,
      graderStatus: null,
      evidence: [{ kind: "x", expected: null, observed: null, artifacts: [{}] }],
    });
    expect(issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining([
        "evidence[0].artifacts[0].storage",
        "evidence[0].artifacts[0].key",
        "evidence[0].artifacts[0].contentType",
        "evidence[0].artifacts[0].size",
      ]),
    );
  });

  it("normalizes and serializes deterministically", () => {
    const normalized = normalizeEvaluationRunAttemptResult({
      ...gradedResult,
      graderId: "  builtin.api-readiness  ",
      evidence: [
        {
          kind: "  api_interaction ",
          expected: null,
          observed: null,
          artifacts: [],
        },
      ],
    });

    expect(normalized.graderId).toBe("builtin.api-readiness");
    expect(normalized.evidence[0].kind).toBe("api_interaction");
    expect(serializeEvaluationRunAttemptResult(normalized)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("throws when normalizing an invalid result", () => {
    expect(() =>
      normalizeEvaluationRunAttemptResult({
        ...skippedResult,
        outcome: "nope",
      } as unknown as EvaluationRunAttemptResult),
    ).toThrow(TypeError);
  });
});
