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
});
