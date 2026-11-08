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

function createGateway(overrides: Partial<SandboxEgressGatewayProps> = {}) {
  return new SandboxEgressGateway(
    {
      props: {
        allowInternet: false,
        allowedHosts: [],
        credentials: [],
        ...overrides,
      },
    } as never,
    {} as never,
  );
}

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
        { host: "api.example.test", header: "authorization", value: "Bearer token-a" },
        { host: "api.example.test", header: "x-workspace-id", value: "workspace-b" },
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
        { host: "api.example.test", header: "x-api-key", value: "default-port" },
        { host: "api.example.test:8443", header: "x-api-key", value: "alternate-port" },
      ],
    });

    await gateway.fetch(new Request("https://api.example.test:8443/v1/items"));
    await gateway.fetch(new Request("https://api.example.test/v1/items"));

    const alternatePortHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    const defaultPortHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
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
      credentials: [{ host: "api.example.test", header: "x-api-key", value: "key-value" }],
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
      credentials: [{ host: "api.example.test", header: "x-api-key", value: "key-value" }],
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
      credentials: [{ host: "api.example.test", header: "x-api-key", value: "key-value" }],
    });

    const response = await gateway.fetch(new Request("http://api.example.test/v1/items"));

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns redirects to the agent instead of following them with credentials", async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response(null, { status: 302, headers: { location: "https://elsewhere.example.test/" } }));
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
});
