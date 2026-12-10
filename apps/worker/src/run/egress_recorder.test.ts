import type { EgressRecord } from "@api-agent-inspector/execution";
import { describe, expect, it } from "vitest";
import {
  admitEgressRecord,
  egressBodyTruncationMarker,
  externalPath,
  isKnownRegistryOrDevtoolEgress,
  isTextLikeContentType,
  maxExternalEgressRecords,
  maxTargetApiEgressRecords,
  maxTotalEgressRecordedBytes,
  readBodySnippet,
  splitEgressRecords,
} from "./egress_recorder.js";

function record(
  category: EgressRecord["category"],
  body?: string,
): EgressRecord {
  return {
    category,
    interaction: {
      method: "GET",
      path: "/v1/items",
      statusCode: 200,
      ...(body === undefined ? {} : { responseBody: body }),
    },
  };
}

describe("egress classification", () => {
  it("ignores known registry hosts regardless of user-agent", () => {
    for (const host of [
      "registry.npmjs.org",
      "files.pythonhosted.org",
      "proxy.golang.org",
      "repo.maven.apache.org",
      "api.nuget.org",
      "static.crates.io",
      "registry-1.docker.io",
      "codeload.github.com",
    ]) {
      expect(isKnownRegistryOrDevtoolEgress(host, "curl/8.0")).toBe(true);
    }
  });

  it("ignores devtool clients on unknown hosts", () => {
    expect(
      isKnownRegistryOrDevtoolEgress(
        "mirror.example.test",
        "npm/10.0 node/v20",
      ),
    ).toBe(true);
    expect(isKnownRegistryOrDevtoolEgress("github.com", "git/2.44.0")).toBe(
      true,
    );
    expect(
      isKnownRegistryOrDevtoolEgress("files.example.test", "pip/24.0"),
    ).toBe(true);
  });

  it("does not ignore docs, blogs, search, or GitHub browsing", () => {
    expect(
      isKnownRegistryOrDevtoolEgress("docs.example.test", "curl/8.0"),
    ).toBe(false);
    expect(isKnownRegistryOrDevtoolEgress("github.com", "curl/8.0")).toBe(
      false,
    );
    expect(isKnownRegistryOrDevtoolEgress("duckduckgo.com", null)).toBe(false);
  });
});

describe("externalPath", () => {
  it("masks every query value and keeps keys and duplicates", () => {
    expect(
      externalPath(new URL("https://docs.example.test/search?q=a&token=b&q=c")),
    ).toBe("/search?q=***&token=***&q=***");
  });

  it("returns the bare pathname without a query", () => {
    expect(externalPath(new URL("https://docs.example.test/guide"))).toBe(
      "/guide",
    );
  });
});

describe("admitEgressRecord", () => {
  it("caps target-API records independently of external records", () => {
    const counts = {
      targetApi: maxTargetApiEgressRecords,
      external: 0,
      totalBytes: 0,
    };

    expect(admitEgressRecord(counts, record("target_api"))).toBe("capped");
    expect(admitEgressRecord(counts, record("external"))).toBe("recorded");
  });

  it("caps external records at their own limit", () => {
    const counts = {
      targetApi: 0,
      external: maxExternalEgressRecords,
      totalBytes: 0,
    };

    expect(admitEgressRecord(counts, record("external"))).toBe("capped");
  });

  it("caps by total recorded bytes across categories", () => {
    const counts = {
      targetApi: 0,
      external: 0,
      totalBytes: maxTotalEgressRecordedBytes,
    };

    expect(admitEgressRecord(counts, record("target_api", "x"))).toBe("capped");
  });
});

describe("splitEgressRecords", () => {
  it("splits target-API and external records preserving order", () => {
    const external = record("external");
    const target = record("target_api", "ok");

    const split = splitEgressRecords([external, target]);

    expect(split.apiInteractions).toEqual([target.interaction]);
    expect(split.external).toEqual([external.interaction]);
  });
});

describe("readBodySnippet", () => {
  it("reads a small text body unchanged", async () => {
    const snippet = await readBodySnippet(
      new Response("hello", { headers: { "content-type": "text/plain" } }).body,
      "text/plain",
    );

    expect(snippet).toEqual({ text: "hello", truncated: false, failed: false });
  });

  it("truncates at the byte cap with a marker", async () => {
    const snippet = await readBodySnippet(
      new Response("x".repeat(20)).body,
      "application/json",
      { maxBytes: 8 },
    );

    expect(snippet.text).toBe(`xxxxxxxx${egressBodyTruncationMarker}`);
    expect(snippet.truncated).toBe(true);
  });

  it("does not store binary content as text", async () => {
    for (const contentType of [
      "application/octet-stream",
      "image/png",
      "application/zip",
    ]) {
      const snippet = await readBodySnippet(
        new Response(new Uint8Array([1, 2, 3])).body,
        contentType,
      );
      expect(snippet.text).toBeUndefined();
      expect(snippet.failed).toBe(false);
    }
  });

  it("fails closed on invalid UTF-8", async () => {
    const snippet = await readBodySnippet(
      new Response(new Uint8Array([0xff, 0xfe])).body,
      "text/plain",
    );

    expect(snippet).toEqual({ truncated: false, failed: true });
  });

  it("returns an empty snippet for a missing body", async () => {
    expect(await readBodySnippet(null, "application/json")).toEqual({
      truncated: false,
      failed: false,
    });
  });

  it("recognises text-like content types", () => {
    expect(isTextLikeContentType("application/json; charset=utf-8")).toBe(true);
    expect(isTextLikeContentType("application/problem+json")).toBe(true);
    expect(isTextLikeContentType("text/html")).toBe(true);
    expect(isTextLikeContentType(null)).toBe(true);
    expect(isTextLikeContentType("application/octet-stream")).toBe(false);
    expect(isTextLikeContentType("video/mp4")).toBe(false);
  });
});
