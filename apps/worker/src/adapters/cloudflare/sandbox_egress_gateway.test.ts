import type { EgressRecord } from "@api-agent-inspector/execution";
import { SandboxEgressGateway } from "./sandbox_egress_gateway.js";
import type { SandboxEgressGatewayProps } from "./sandbox_egress_gateway.js";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  WorkerEntrypoint: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

function createRecorderEnv(
  outcome: () => Promise<"recorded" | "capped"> = async () => "recorded",
) {
  const calls: EgressRecord[] = [];
  const stub = {
    recordEgressInteraction: vi.fn(async (record: EgressRecord) => {
      calls.push(record);
      return outcome();
    }),
  };
  const namespace = {
    get: vi.fn(() => stub),
    idFromString: vi.fn(() => "do-id"),
  };
  const pending: Promise<unknown>[] = [];
  return {
    env: { RUN_SANDBOXES: namespace },
    stub,
    namespace,
    calls,
    pending,
  };
}

async function flushRecordings(
  recorder: ReturnType<typeof createRecorderEnv>,
): Promise<void> {
  await Promise.allSettled(recorder.pending.splice(0));
}

function createGateway(
  overrides: Partial<SandboxEgressGatewayProps> = {},
  recorder = createRecorderEnv(),
) {
  return new SandboxEgressGateway(
    {
      props: {
        allowInternet: false,
        allowedHosts: [],
        credentials: [],
        recordedTargetHosts: [],
        sandboxId: "sandbox-do-id",
        recordingScope: {
          evaluationId: "eval_test",
          runId: "run_test",
          attempt: 1,
        },
        ...overrides,
      },
      waitUntil: (pending: Promise<unknown>) => {
        recorder.pending.push(pending);
      },
    } as never,
    recorder.env as never,
  );
}

const targetCredential = {
  host: "api.example.test",
  header: "authorization",
  prefix: "Bearer ",
  value: "synthetic-secret",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SandboxEgressGateway", () => {
  it("proxies a request to an allowed host", async () => {
    const proxyResponse = new Response("ok");
    const fetchMock = vi.fn(async () => proxyResponse);
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({ allowedHosts: ["api.example.test"] });
    const request = new Request("https://api.example.test/v1/items");

    const response = await gateway.fetch(request);

    expect(response).toBe(proxyResponse);
    expect(fetchMock).toHaveBeenCalledWith(request);
  });

  it("denies a host that is not on the run's allowlist", async () => {
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({ allowedHosts: ["api.example.test"] });

    const response = await gateway.fetch(
      new Request("https://evil.example.com/exfiltrate"),
    );

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets any host through when the policy allows the internet", async () => {
    const proxyResponse = new Response("ok");
    const fetchMock = vi.fn(async () => proxyResponse);
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({ allowInternet: true });

    const response = await gateway.fetch(
      new Request("https://docs.example.com/guide"),
    );

    expect(response).toBe(proxyResponse);
  });

  it("attaches an outbound credential without exposing it to the sandbox", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      credentials: [
        {
          host: "api.example.test",
          header: "authorization",
          prefix: "Bearer ",
          value: "synthetic-secret",
        },
      ],
    });

    await gateway.fetch(new Request("https://api.example.test/v1/items"));

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    const headers = new Headers(init?.headers);
    expect(headers.get("authorization")).toBe("Bearer synthetic-secret");
  });

  it("attaches every connection header to requests for its host", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      credentials: [
        {
          host: "api.example.test",
          header: "authorization",
          value: "Bearer token-a",
        },
        {
          host: "api.example.test",
          header: "x-workspace-id",
          value: "workspace-b",
        },
        { host: "other.example.test", header: "x-other", value: "other-c" },
      ],
    });

    await gateway.fetch(
      new Request("https://api.example.test/v1/items", {
        headers: { accept: "application/json" },
      }),
    );

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("authorization")).toBe("Bearer token-a");
    expect(headers.get("x-workspace-id")).toBe("workspace-b");
    expect(headers.get("x-other")).toBeNull();
    expect(headers.get("accept")).toBe("application/json");
  });

  it("matches the registered host exactly, including the port", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      credentials: [
        {
          host: "api.example.test",
          header: "x-api-key",
          value: "default-port",
        },
        {
          host: "api.example.test:8443",
          header: "x-api-key",
          value: "alternate-port",
        },
      ],
    });

    await gateway.fetch(new Request("https://api.example.test:8443/v1/items"));
    await gateway.fetch(new Request("https://api.example.test/v1/items"));

    const alternatePortHeaders = new Headers(
      fetchMock.mock.calls[0]?.[1]?.headers,
    );
    const defaultPortHeaders = new Headers(
      fetchMock.mock.calls[1]?.[1]?.headers,
    );
    expect(alternatePortHeaders.get("x-api-key")).toBe("alternate-port");
    expect(defaultPortHeaders.get("x-api-key")).toBe("default-port");
  });

  it("does not attach a header registered without a port to another port", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      allowInternet: true,
      credentials: [
        { host: "api.example.test", header: "x-api-key", value: "key-value" },
      ],
    });

    await gateway.fetch(new Request("https://api.example.test:8443/v1/items"));

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-api-key")).toBeNull();
  });

  it("attaches nothing to an unrelated host", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      allowInternet: true,
      credentials: [
        { host: "api.example.test", header: "x-api-key", value: "key-value" },
      ],
    });

    await gateway.fetch(new Request("https://other.example.test/v1/items"));

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("x-api-key")).toBeNull();
  });

  it("refuses plain-HTTP requests to a credentialed host without sending the request", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      allowInternet: true,
      credentials: [
        { host: "api.example.test", header: "x-api-key", value: "key-value" },
      ],
    });

    const response = await gateway.fetch(
      new Request("http://api.example.test/v1/items"),
    );

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns redirects to the agent instead of following them with credentials", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://elsewhere.example.test/" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({
      credentials: [
        { host: "api.example.test", header: "x-api-key", value: "key-value" },
      ],
    });

    const response = await gateway.fetch(
      new Request("https://api.example.test/v1/items"),
    );

    expect(response.status).toBe(302);
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it("records a target-API request with redacted snippets and proxies it unchanged", async () => {
    const recorder = createRecorderEnv();
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(
      async () =>
        new Response(JSON.stringify({ echo: "Bearer synthetic-secret" }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    const response = await gateway.fetch(
      new Request(
        "https://api.example.test/v1/items?api_key=synthetic-secret",
        {
          method: "POST",
          headers: {
            authorization: "Bearer placeholder-value",
            "content-type": "application/json",
          },
          body: JSON.stringify({ name: "widget", note: "synthetic-secret" }),
        },
      ),
    );

    expect(response.status).toBe(201);
    await expect(response.text()).resolves.toBe(
      JSON.stringify({ echo: "Bearer synthetic-secret" }),
    );
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer synthetic-secret",
    );
    await flushRecordings(recorder);
    expect(recorder.calls).toHaveLength(1);
    expect(recorder.namespace.idFromString).toHaveBeenCalledWith(
      "sandbox-do-id",
    );
    const record = recorder.calls[0];
    expect(record?.category).toBe("target_api");
    expect(record?.interaction).toMatchObject({
      method: "POST",
      path: "/v1/items?api_key=[REDACTED]",
      statusCode: 201,
      host: "api.example.test",
    });
    expect(record?.interaction.requestBody).toContain("widget");
    const serialized = JSON.stringify(record);
    expect(serialized).not.toContain("synthetic-secret");
    expect(serialized).not.toContain("placeholder-value");
  });

  it("does not record model-provider credential traffic", async () => {
    const recorder = createRecorderEnv();
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway(
      { credentials: [targetCredential] },
      recorder,
    );

    await gateway.fetch(new Request("https://api.example.test/v1/items"));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(recorder.stub.recordEgressInteraction).not.toHaveBeenCalled();
  });

  it("records external traffic metadata-only with masked query values", async () => {
    const recorder = createRecorderEnv();
    const fetchMock = vi.fn(
      async () =>
        new Response("<html>guide</html>", {
          headers: { "content-type": "text/html" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({ allowInternet: true }, recorder);

    const response = await gateway.fetch(
      new Request("https://docs.example.test/guide?token=abc123&q=widgets"),
    );

    await expect(response.text()).resolves.toBe("<html>guide</html>");
    await flushRecordings(recorder);
    expect(recorder.calls).toEqual([
      {
        category: "external",
        interaction: {
          method: "GET",
          path: "/guide?token=[REDACTED]&q=***",
          statusCode: 200,
          host: "docs.example.test",
          durationMs: expect.any(Number),
        },
      },
    ]);
  });

  it("ignores known registry and devtool traffic", async () => {
    const recorder = createRecorderEnv();
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway({ allowInternet: true }, recorder);

    await gateway.fetch(new Request("https://registry.npmjs.org/react"));
    await gateway.fetch(
      new Request("https://github.com/facebook/react.git/info/refs", {
        headers: { "user-agent": "git/2.44.0" },
      }),
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(recorder.stub.recordEgressInteraction).not.toHaveBeenCalled();
  });

  it("still records GitHub docs browsing that is not devtool traffic", async () => {
    const recorder = createRecorderEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("readme")),
    );
    const gateway = createGateway({ allowInternet: true }, recorder);

    await gateway.fetch(
      new Request("https://github.com/facebook/react", {
        headers: { "user-agent": "curl/8.0" },
      }),
    );
    await flushRecordings(recorder);

    expect(recorder.calls[0]?.category).toBe("external");
    expect(recorder.calls[0]?.interaction.host).toBe("github.com");
  });

  it("returns the proxied response when recording fails", async () => {
    const recorder = createRecorderEnv(async () => {
      throw new DOMException("storage down", "Error");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("still-ok")),
    );
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    const response = await gateway.fetch(
      new Request("https://api.example.test/v1/items"),
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe("still-ok");
    await flushRecordings(recorder);
    expect(warn).toHaveBeenCalledWith(
      "egress.recording_failed",
      expect.objectContaining({
        evaluationId: "eval_test",
        runId: "run_test",
        attempt: 1,
        category: "target_api",
      }),
    );
  });

  it("logs a diagnostic when the recorder caps the run", async () => {
    const recorder = createRecorderEnv(async () => "capped");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("ok")),
    );
    const gateway = createGateway({ allowInternet: true }, recorder);

    await gateway.fetch(new Request("https://docs.example.test/guide"));
    await flushRecordings(recorder);

    expect(warn).toHaveBeenCalledWith(
      "egress.recording_capped",
      expect.objectContaining({ category: "external" }),
    );
  });

  it("truncates large text snippets and omits binary bodies", async () => {
    const recorder = createRecorderEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(new Uint8Array([0, 1, 2, 3]), {
            headers: { "content-type": "application/octet-stream" },
          }),
      ),
    );
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    await gateway.fetch(
      new Request("https://api.example.test/v1/blob", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "x".repeat(5000),
      }),
    );

    await flushRecordings(recorder);
    const interaction = recorder.calls[0]?.interaction;
    expect(interaction?.requestBody).toHaveLength(4096 + "…[truncated]".length);
    expect(interaction?.requestBody?.endsWith("…[truncated]")).toBe(true);
    expect(interaction?.responseBody).toBeUndefined();
  });

  it("does not record when the upstream request fails", async () => {
    const recorder = createRecorderEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("upstream down");
      }),
    );
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    await expect(
      gateway.fetch(new Request("https://api.example.test/v1/items")),
    ).rejects.toThrow("upstream down");
    expect(recorder.stub.recordEgressInteraction).not.toHaveBeenCalled();
  });

  it("redacts a secret that straddles the snippet truncation boundary", async () => {
    const recorder = createRecorderEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("ok")),
    );
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    await gateway.fetch(
      new Request("https://api.example.test/v1/items", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: `${"x".repeat(4090)}synthetic-secret`,
      }),
    );
    await flushRecordings(recorder);

    const body = recorder.calls[0]?.interaction.requestBody ?? "";
    expect(body).not.toContain("synthetic-secret");
    expect(body).not.toContain("synthetic");
    expect(body.startsWith("x".repeat(100))).toBe(true);
    expect(body.endsWith("…[truncated]")).toBe(true);
  });

  it("redacts percent-encoded credential forms in the recorded path", async () => {
    const recorder = createRecorderEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("{}", {
            headers: { "content-type": "application/json" },
          }),
      ),
    );
    const gateway = createGateway(
      {
        credentials: [
          {
            host: "api.example.test",
            header: "x-api-key",
            value: "s3cr3t+key/=",
          },
        ],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    await gateway.fetch(
      new Request("https://api.example.test/v1/items?data=s3cr3t%2Bkey%2F%3D"),
    );
    await flushRecordings(recorder);

    const serialized = JSON.stringify(recorder.calls[0]);
    expect(serialized).not.toContain("s3cr3t");
    expect(recorder.calls[0]?.interaction.path).toContain("[REDACTED]");
  });

  it("does not clone binary request bodies", async () => {
    const recorder = createRecorderEnv();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(new Uint8Array([9]), {
            headers: { "content-type": "application/octet-stream" },
          }),
      ),
    );
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );
    const request = new Request("https://api.example.test/v1/blob", {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: new Uint8Array([1, 2, 3]),
    });
    const cloneSpy = vi.spyOn(request, "clone");

    await gateway.fetch(request);
    await flushRecordings(recorder);

    expect(cloneSpy).not.toHaveBeenCalled();
    expect(recorder.calls[0]?.interaction.requestBody).toBeUndefined();
    expect(recorder.calls[0]?.interaction.responseBody).toBeUndefined();
  });

  it("returns streaming responses without waiting for the body snippet", async () => {
    const recorder = createRecorderEnv();
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const stream = new ReadableStream<Uint8Array>({
      start(next) {
        controller = next;
        next.enqueue(new TextEncoder().encode("x"));
      },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(stream, {
            headers: { "content-type": "text/plain" },
          }),
      ),
    );
    const gateway = createGateway(
      {
        credentials: [targetCredential],
        recordedTargetHosts: ["api.example.test"],
      },
      recorder,
    );

    const startedAt = performance.now();
    const response = await gateway.fetch(
      new Request("https://api.example.test/v1/stream"),
    );
    const elapsedMs = performance.now() - startedAt;

    expect(elapsedMs).toBeLessThan(500);
    expect(response.status).toBe(200);
    controller?.close();
    await flushRecordings(recorder);
    expect(recorder.calls).toHaveLength(1);
    await response.body?.cancel().catch(() => undefined);
  });
});
