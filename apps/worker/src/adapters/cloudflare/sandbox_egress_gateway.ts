import { WorkerEntrypoint } from "cloudflare:workers";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

export interface SandboxEgressGatewayProps {
  allowedHosts: readonly string[];
}

/**
 * Deny-by-default egress proxy for intercepting sandbox hosts. The Durable
 * Object registers one interception per allowed host, so the container can only
 * reach those hosts; this entrypoint re-checks the destination before proxying.
 */
export class SandboxEgressGateway extends WorkerEntrypoint<
  CloudflareEvaluationWorkerEnvironment,
  SandboxEgressGatewayProps
> {
  async fetch(request: Request): Promise<Response> {
    const hostname = new URL(request.url).hostname;
    if (!this.ctx.props.allowedHosts.includes(hostname)) {
      return new Response("Blocked by the sandbox egress policy", {
        status: 403,
      });
    }

    return fetch(request);
  }
}
