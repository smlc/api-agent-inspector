import { WorkerEntrypoint } from "cloudflare:workers";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";

export interface SandboxEgressCredential {
  host: string;
  header: string;
  prefix?: string;
  value: string;
}

export interface SandboxEgressGatewayProps {
  allowInternet: boolean;
  allowedHosts: readonly string[];
  credentials: readonly SandboxEgressCredential[];
}

/**
 * Egress proxy for intercepted sandbox hosts. It attaches per-run credentials to
 * outbound requests so the secret never enters the sandbox, then applies the
 * run's network policy to hosts without a credential. Internet access is
 * unrestricted by default; an allowlist applies only when internet is disabled.
 * Credentials are attached only to HTTPS requests to the exact registered host
 * and port; plain-HTTP requests to that host are refused.
 */
export class SandboxEgressGateway extends WorkerEntrypoint<
  CloudflareEvaluationWorkerEnvironment,
  SandboxEgressGatewayProps
> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const hostnames = new Set([url.hostname, url.host]);
    const credentials = this.ctx.props.credentials.filter(
      (entry) => entry.host.toLowerCase() === url.host,
    );

    if (credentials.length > 0) {
      if (url.protocol !== "https:") {
        return new Response(
          "API connection headers are only sent over HTTPS",
          { status: 403 },
        );
      }
      const headers = new Headers(request.headers);
      for (const credential of credentials) {
        headers.set(
          credential.header,
          `${credential.prefix ?? ""}${credential.value}`,
        );
      }
      return fetch(request, { headers, redirect: "manual" });
    }

    const allowed =
      this.ctx.props.allowInternet ||
      this.ctx.props.allowedHosts.some((host) => hostnames.has(host));
    if (!allowed) {
      return new Response("Blocked by the sandbox egress policy", {
        status: 403,
      });
    }

    return fetch(request);
  }
}
