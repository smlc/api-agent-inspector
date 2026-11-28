import { describe, expect, it } from "vitest";
import { AttemptRedactor } from "./attempt_redactor.js";
import { contentTypeForPath, sanitizeArtifact } from "./artifact_sanitizer.js";

const secret = "sk-live-secret-42";
const encoder = new TextEncoder();

function redactorWithSecret(): AttemptRedactor {
  const redactor = new AttemptRedactor();
  redactor.register(secret);
  return redactor;
}

describe("sanitizeArtifact", () => {
  it("stores clean text unchanged with no redaction", () => {
    const result = sanitizeArtifact(
      {
        path: "/workspace/server.go",
        content: encoder.encode("package main"),
        contentType: "x",
      },
      redactorWithSecret(),
    );

    expect(result).toEqual({
      kind: "clean",
      artifact: {
        path: "/workspace/server.go",
        content: encoder.encode("package main"),
        contentType: "text/plain",
        redaction: "none",
      },
    });
  });

  it("redacts known secrets in text and marks the artifact as redacted", () => {
    const result = sanitizeArtifact(
      {
        path: "/workspace/notes.md",
        content: encoder.encode(`token ${secret}`),
        contentType: "x",
      },
      redactorWithSecret(),
    );

    expect(result.kind).toBe("clean");
    if (result.kind !== "clean") return;
    expect(new TextDecoder().decode(result.artifact.content)).toBe(
      "token [REDACTED]",
    );
    expect(result.artifact.redaction).toBe("text_redacted");
    expect(result.artifact.contentType).toBe("text/markdown");
  });

  it("refuses binary content that contains NUL bytes, even with a text-looking tail", () => {
    const content = new Uint8Array([
      0x89,
      0x50,
      0x4e,
      0x47,
      0x00,
      0x00,
      ...encoder.encode(`tEXt ${secret}`),
    ]);

    expect(
      sanitizeArtifact(
        { path: "/workspace/logo.png", content, contentType: "image/png" },
        redactorWithSecret(),
      ),
    ).toEqual({ kind: "refused", reason: "binary_not_sanitizable" });
  });

  it("refuses bytes that are not valid UTF-8", () => {
    expect(
      sanitizeArtifact(
        {
          path: "/workspace/blob.txt",
          content: new Uint8Array([0xff, 0xfe, 0x41]),
          contentType: "x",
        },
        redactorWithSecret(),
      ),
    ).toEqual({ kind: "refused", reason: "invalid_utf8" });
  });

  it("refuses text that carries a base64 or percent-encoded form of a secret", () => {
    const redactor = redactorWithSecret();
    const base64 = Buffer.from(secret).toString("base64");

    expect(
      sanitizeArtifact(
        {
          path: "/workspace/a.txt",
          content: encoder.encode(`x=${base64}`),
          contentType: "x",
        },
        redactor,
      ),
    ).toEqual({ kind: "refused", reason: "encoded_secret_detected" });

    const spaced = new AttemptRedactor();
    spaced.register("sk live/42");
    expect(
      sanitizeArtifact(
        {
          path: "/workspace/b.txt",
          content: encoder.encode("q=sk%20live%2F42"),
          contentType: "x",
        },
        spaced,
      ),
    ).toEqual({ kind: "refused", reason: "encoded_secret_detected" });
  });

  it("never echoes the refused content in the refusal", () => {
    const result = sanitizeArtifact(
      {
        path: "/workspace/logo.png",
        content: new Uint8Array([0, ...encoder.encode(secret)]),
        contentType: "image/png",
      },
      redactorWithSecret(),
    );

    expect(JSON.stringify(result)).not.toContain(secret);
  });
});

describe("contentTypeForPath", () => {
  it("maps known extensions and defaults to plain text", () => {
    expect(contentTypeForPath("/workspace/out.JSON")).toBe("application/json");
    expect(contentTypeForPath("/workspace/main.go")).toBe("text/plain");
    expect(contentTypeForPath("/workspace/Makefile")).toBe("text/plain");
  });
});
