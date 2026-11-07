import { describe, expect, it } from "vitest";
import {
  apiConnectionHeaderValueMaxLength,
  checkApiConnectionHeader,
  isReservedApiConnectionHeaderName,
  parseApiConnectionSandboxUrl,
} from "./api_connection_headers.js";

describe("checkApiConnectionHeader", () => {
  it("accepts a valid header and records its lowercase name", () => {
    const seen = new Set<string>();

    expect(
      checkApiConnectionHeader("Authorization", "Bearer token", seen),
    ).toEqual({});
    expect(seen).toEqual(new Set(["authorization"]));
  });

  it("rejects invalid, reserved, and duplicate names regardless of casing", () => {
    const seen = new Set<string>();
    checkApiConnectionHeader("X-Api-Key", "one", seen);

    expect(checkApiConnectionHeader("Bad Name", "one", seen).name).toBe(
      "Use a valid HTTP header name, without spaces.",
    );
    expect(checkApiConnectionHeader("Host", "one", seen).name).toBe(
      "This header is reserved for the gateway.",
    );
    expect(checkApiConnectionHeader("x-api-key", "two", seen).name).toBe(
      "Header names must be unique, regardless of casing.",
    );
  });

  it("does not record a rejected name, so it cannot cause a duplicate error later", () => {
    const seen = new Set<string>();
    checkApiConnectionHeader("Host", "one", seen);

    expect(seen.has("host")).toBe(false);
  });

  it("rejects multi-line values and values over the length limit", () => {
    const seen = new Set<string>();

    expect(checkApiConnectionHeader("X-A", "line\nbreak", seen).value).toMatch(
      /one line/,
    );
    expect(
      checkApiConnectionHeader(
        "X-B",
        "x".repeat(apiConnectionHeaderValueMaxLength + 1),
        seen,
      ).value,
    ).toMatch(/one line/);
  });

  it("leaves empty values to the caller, because the form treats them as incomplete", () => {
    expect(checkApiConnectionHeader("X-Empty", "", new Set())).toEqual({});
  });
});

describe("isReservedApiConnectionHeaderName", () => {
  it("blocks framing, hop-by-hop, proxy, and sec- headers", () => {
    for (const name of [
      "Transfer-Encoding",
      "proxy-authorization",
      "Proxy-Foo",
      "Sec-Fetch-Mode",
    ]) {
      expect(isReservedApiConnectionHeaderName(name)).toBe(true);
    }
    expect(isReservedApiConnectionHeaderName("X-Workspace-Id")).toBe(false);
  });
});

describe("parseApiConnectionSandboxUrl", () => {
  it("accepts https URLs and trims whitespace", () => {
    const result = parseApiConnectionSandboxUrl(
      "  https://sandbox.example.test/v1  ",
    );

    expect(result.ok && result.url.host).toBe("sandbox.example.test");
  });

  it("reports malformed input separately from unsupported schemes and credentials", () => {
    expect(parseApiConnectionSandboxUrl("not a url")).toEqual({
      ok: false,
      reason: "malformed",
    });
    expect(parseApiConnectionSandboxUrl("ftp://sandbox.example.test")).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(parseApiConnectionSandboxUrl("http://sandbox.example.test")).toEqual(
      {
        ok: false,
        reason: "unsupported",
      },
    );
    expect(parseApiConnectionSandboxUrl("http://localhost:8080")).toEqual({
      ok: false,
      reason: "unsupported",
    });
    expect(
      parseApiConnectionSandboxUrl("https://user:pass@sandbox.example.test"),
    ).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });
});
