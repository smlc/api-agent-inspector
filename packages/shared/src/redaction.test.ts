import {
  redactEnvironmentVariables,
  redactError,
  redactEvidenceValue,
  redactSecretText,
} from "./redaction.js";
import { describe, expect, it } from "vitest";

describe("redaction", () => {
  it("redacts known secrets and configured patterns while preserving context", () => {
    expect(
      redactSecretText(
        "Request failed for /v1/items: Authorization: Bearer live-secret-123; request_id=req_42",
        {
          knownSecretValues: ["live-secret-123"],
          patterns: [/req_[0-9]+/],
        },
      ),
    ).toBe(
      "Request failed for /v1/items: Authorization: Bearer [REDACTED]; request_id=[REDACTED]",
    );
    expect(redactSecretText("api_key=secret-value status=403")).toBe(
      "api_key=[REDACTED] status=403",
    );
  });

  it("redacts JSON-encoded secrets whose names are quoted", () => {
    expect(redactSecretText('{"api_key":"sk-live-111"}')).toBe(
      '{"api_key":[REDACTED]}',
    );
    expect(redactSecretText('{"authorization":"Bearer tok-abc"}')).toBe(
      '{"authorization":[REDACTED]}',
    );
    expect(redactSecretText('{"data":{"client_secret":"cs-9"}}')).toBe(
      '{"data":{"client_secret":[REDACTED]}}',
    );
    expect(redactSecretText('{"password": "p@ss w0rd", "token":"abc"}')).toBe(
      '{"password": [REDACTED], "token":[REDACTED]}',
    );
    expect(redactSecretText('{"nested":{"api_key":["a","b"]}}')).toBe(
      '{"nested":{"api_key":[REDACTED]}}',
    );
    expect(
      redactEvidenceValue({ body: '{"api_key":"sk-live-9","ok":1}' }),
    ).toEqual({ body: '{"api_key":[REDACTED],"ok":1}' });
  });

  it("keeps redaction stable when applied to already-redacted text", () => {
    const once = redactSecretText("api_key=secret-value status=403");
    expect(redactSecretText(once)).toBe(once);
    expect(
      redactSecretText(
        "Request failed: Authorization: Bearer live-secret-123",
        { knownSecretValues: ["live-secret-123"] },
      ),
    ).toBe("Request failed: Authorization: Bearer [REDACTED]");
  });

  it("redacts secret environment values by name and configured name", () => {
    expect(
      redactEnvironmentVariables(
        {
          ACME_API_TOKEN: "credential-value",
          PRIVATE_ENDPOINT: "https://example.test?token=inline-secret",
          LOG_LEVEL: "debug",
        },
        {
          secretEnvironmentVariableNames: ["PRIVATE_ENDPOINT"],
          knownSecretValues: ["credential-value"],
        },
      ),
    ).toEqual({
      ACME_API_TOKEN: "[REDACTED]",
      PRIVATE_ENDPOINT: "[REDACTED]",
      LOG_LEVEL: "debug",
    });
  });

  it("redacts nested evidence surfaces and errors", () => {
    const evidence = redactEvidenceValue(
      {
        stdout: "GET /v1/items returned 403; token=live-token",
        stderr: "connect failed; request=req-1",
        trace: [{ authorization: "Bearer raw-auth", detail: "retry in 2s" }],
        artifact: { content: "access_token: artifact-token" },
      },
      {
        knownSecretValues: ["live-token", "raw-auth", "artifact-token"],
        patterns: [/req-1/],
      },
    );

    expect(evidence).toEqual({
      stdout: "GET /v1/items returned 403; token=[REDACTED]",
      stderr: "connect failed; request=[REDACTED]",
      trace: [{ authorization: "[REDACTED]", detail: "retry in 2s" }],
      artifact: { content: "access_token: [REDACTED]" },
    });
    expect(
      redactError(new Error("API call failed with password=leaked; status 500")),
    ).toMatchObject({
      name: "Error",
      message: "API call failed with password=[REDACTED]; status 500",
    });
  });

  it("fails closed for binary artifacts and screenshots", () => {
    expect(() => redactEvidenceValue(new Uint8Array([1, 2, 3]))).toThrow(
      "Binary evidence must be sanitized by a media-aware processor before persistence",
    );
  });
});
