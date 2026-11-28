import { describe, expect, it } from "vitest";
import { AttemptRedactor } from "./attempt_redactor.js";

describe("AttemptRedactor", () => {
  it("masks registered values in text", () => {
    const redactor = new AttemptRedactor();
    redactor.register("sk-live-123");

    expect(redactor.text("key=sk-live-123 ok")).toBe("key=[REDACTED] ok");
  });

  it("also masks the bare token behind a Bearer or Basic scheme", () => {
    const redactor = new AttemptRedactor();
    redactor.register("Bearer tok-abc");

    expect(redactor.text("echo tok-abc")).toBe("echo [REDACTED]");
    expect(redactor.text("Authorization: Bearer tok-abc")).toBe(
      "Authorization: [REDACTED]",
    );
  });

  it("ignores empty values", () => {
    const redactor = new AttemptRedactor();
    redactor.register("");
    redactor.register("   ");

    expect(redactor.text("nothing to hide")).toBe("nothing to hide");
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
