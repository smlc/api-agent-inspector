import { SandboxEgressGateway } from "./sandbox_egress_gateway.js";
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

function createGateway(allowedHosts: string[]) {
  return new SandboxEgressGateway(
    { props: { allowedHosts } } as never,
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
    const gateway = createGateway(["api.example.test"]);
    const request = new Request("https://api.example.test/v1/items");

    const response = await gateway.fetch(request);

    expect(response).toBe(proxyResponse);
    expect(fetchMock).toHaveBeenCalledWith(request);
  });

  it("denies a host that is not on the run's allowlist", async () => {
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    const gateway = createGateway(["api.example.test"]);

    const response = await gateway.fetch(
      new Request("https://evil.example.com/exfiltrate"),
    );

    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
