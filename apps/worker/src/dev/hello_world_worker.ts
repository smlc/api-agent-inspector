import { EvaluationSandboxDurableObject } from "../adapters/cloudflare/evaluation_sandbox_durable_object.js";
import { SandboxEgressGateway } from "../adapters/cloudflare/sandbox_egress_gateway.js";
import type { CloudflareHelloWorldSandboxEnvironment } from "./hello_world_sandbox_run.js";
import { runHelloWorldSandbox } from "./hello_world_sandbox_run.js";

export { EvaluationSandboxDurableObject, SandboxEgressGateway };

const usage =
  "POST /run boots a real Cloudflare Sandbox and runs the hello-world evaluation.\n";

export default {
  async fetch(
    request: Request,
    env: CloudflareHelloWorldSandboxEnvironment,
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname !== "/run") {
      return new Response(usage, { status: 200 });
    }

    if (request.method !== "POST") {
      return new Response("Method Not Allowed\n", { status: 405 });
    }

    try {
      const report = await runHelloWorldSandbox(env);
      return new Response(JSON.stringify(report, null, 2), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    } catch (error) {
      return new Response(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
        }),
        { status: 500, headers: { "content-type": "application/json" } },
      );
    }
  },
};
