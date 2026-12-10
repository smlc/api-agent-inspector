import {
  validateEvaluationRunAttemptResult,
  type ArtifactReference,
  type EvaluationRunAttemptResult,
} from "@api-agent-inspector/shared";
import { describe, expect, it } from "vitest";
import { AttemptRedactor, freeText } from "./attempt_redactor.js";

const reference = {
  storage: "r2",
  key: "tenant/eval_1/run_1/attempt-1/workspace/a.go",
  contentType: "text/plain",
  size: 1,
  sha256: "ab".repeat(32),
  redaction: "none",
} satisfies ArtifactReference;

function attemptResult(
  artifact: ArtifactReference,
): EvaluationRunAttemptResult {
  return {
    outcome: "completed",
    reason: null,
    failureCategory: null,
    graderId: "builtin.api-readiness",
    graderStatus: "pass",
    graderExplanation: "a check",
    durationMs: 1,
    evidence: [
      {
        kind: "api_interaction",
        expected: { statusCode: 201 },
        observed: { note: "a" },
        artifacts: [artifact],
      },
    ],
    observedEvidence: {
      repository: { snapshotDigest: "pin-1" },
      runtime: { name: "go", version: "1.24" },
      dependencies: [],
      commands: [{ command: "go test ./...", exitCode: 0, durationMs: 1 }],
      sdkUsage: [{ packageName: "sdk", version: "1.0.0" }],
      apiInteractions: [],
      artifacts: [artifact],
    },
  };
}

describe("AttemptRedactor", () => {
  it("masks registered values in text", () => {
    const redactor = new AttemptRedactor();
    redactor.register("sk-live-123");

    expect(redactor.text(freeText("key=sk-live-123 ok"))).toBe(
      "key=[REDACTED] ok",
    );
  });

  it("also masks the bare token behind a Bearer or Basic scheme", () => {
    const redactor = new AttemptRedactor();
    redactor.register("Bearer tok-abc");

    expect(redactor.text(freeText("echo tok-abc"))).toBe("echo [REDACTED]");
    expect(redactor.text(freeText("Authorization: Bearer tok-abc"))).toBe(
      "Authorization: [REDACTED]",
    );
  });

  it("ignores empty values", () => {
    const redactor = new AttemptRedactor();
    redactor.register("");
    redactor.register("   ");

    expect(redactor.text(freeText("nothing to hide"))).toBe("nothing to hide");
  });

  it("accepts only free text, so an identifier must be declared as free text first", () => {
    const redactor = new AttemptRedactor();
    redactor.register("sk-live-123");
    const identifier: string = "run_123456789012345";

    // @ts-expect-error a plain string is an identifier until it is wrapped in freeText
    redactor.text(identifier);

    expect(redactor.text(freeText("key=sk-live-123"))).toBe("key=[REDACTED]");
  });

  it("masks values inside nested evidence and error messages", () => {
    const redactor = new AttemptRedactor();
    redactor.register("sk-live-123");

    expect(
      redactor.value({ observed: { stdout: "saw sk-live-123" }, reason: null }),
    ).toEqual({ observed: { stdout: "saw [REDACTED]" }, reason: null });
    expect(redactor.error(new Error("bad sk-live-123")).message).toBe(
      "bad [REDACTED]",
    );
  });

  it("lists percent-encoded and base64 forms of each secret", () => {
    const redactor = new AttemptRedactor();
    redactor.register("a b/c");

    expect(redactor.encodedForms()).toEqual([
      "a%20b%2Fc",
      Buffer.from("a b/c").toString("base64"),
    ]);
  });
});

describe("AttemptRedactor.result", () => {
  it("redacts free text and leaves identifiers, digests, and references exact", () => {
    const redactor = new AttemptRedactor();
    redactor.register("a");

    const result = redactor.result(attemptResult(reference));

    expect(result.graderExplanation).toBe("[REDACTED] check");
    expect(result.evidence[0]?.observed).toEqual({ note: "[REDACTED]" });
    expect(result.evidence[0]?.expected).toEqual({ statusCode: 201 });
    expect(result.graderId).toBe("builtin.api-readiness");
    expect(result.observedEvidence?.repository?.snapshotDigest).toBe("pin-1");
    expect(result.observedEvidence?.artifacts).toEqual([reference]);
    expect(result.evidence[0]?.artifacts).toEqual([reference]);
    expect(validateEvaluationRunAttemptResult(result)).toEqual([]);
  });

  it("redacts command text and API and diagnostic paths", () => {
    const redactor = new AttemptRedactor();
    redactor.register("secret-token");
    const base = attemptResult(reference);
    const result = redactor.result({
      ...base,
      observedEvidence: {
        ...base.observedEvidence!,
        commands: [
          { command: "curl -H secret-token", exitCode: 0, durationMs: 1 },
        ],
        apiInteractions: [
          {
            method: "GET",
            path: "/v1/secret-token",
            statusCode: 200,
            host: "api.example.test",
            requestBody: '{"token":"secret-token"}',
            responseBody: "echo secret-token",
            durationMs: 7,
          },
        ],
        artifactDiagnostics: [
          { path: "/workspace/secret-token.txt", reason: "collection_failed" },
        ],
      },
    });

    expect(result.observedEvidence?.commands[0]?.command).toBe(
      "curl -H [REDACTED]",
    );
    expect(result.observedEvidence?.apiInteractions[0]?.path).toBe(
      "/v1/[REDACTED]",
    );
    expect(result.observedEvidence?.apiInteractions[0]).toMatchObject({
      host: "api.example.test",
      requestBody: '{"token":[REDACTED]}',
      responseBody: "echo [REDACTED]",
      durationMs: 7,
    });
    expect(result.observedEvidence?.artifactDiagnostics).toEqual([
      { path: "/workspace/[REDACTED].txt", reason: "collection_failed" },
    ]);
  });
});
