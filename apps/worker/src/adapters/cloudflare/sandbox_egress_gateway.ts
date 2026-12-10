import type { EgressRecord } from "@api-agent-inspector/execution";
import { redactSecretText } from "@api-agent-inspector/shared";
import { WorkerEntrypoint } from "cloudflare:workers";
import type { CloudflareEvaluationWorkerEnvironment } from "./cloudflare_environment.js";
import {
  capEgressPath,
  egressBodyTruncationMarker,
  externalPath,
  isKnownRegistryOrDevtoolEgress,
  isTextLikeContentType,
  maxEgressBodySnippetBytes,
  readBodySnippet,
  targetApiPath,
  truncateTextToBytes,
  type BodySnippet,
} from "../../run/egress_recorder.js";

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
  recordedTargetHosts: readonly string[];
  sandboxId: string;
  recordingScope: {
    evaluationId: string;
    runId: string;
    attempt: number;
  };
}

const credentialSchemePrefix = /^(?:Bearer|Basic)\s+(.+)$/i;
const recordTimeoutMs = 2000;

function addSecretForms(values: Set<string>, candidate: string): void {
  if (candidate === "") {
    return;
  }
  values.add(candidate);
  values.add(encodeURIComponent(candidate));
  values.add(
    new URLSearchParams({ value: candidate }).toString().slice("value=".length),
  );
  const scheme = credentialSchemePrefix.exec(candidate.trim());
  if (scheme !== null) {
    addSecretForms(values, scheme[1] ?? "");
  }
}

function secretValues(
  credentials: readonly SandboxEgressCredential[],
): string[] {
  const values = new Set<string>();
  for (const credential of credentials) {
    addSecretForms(values, `${credential.prefix ?? ""}${credential.value}`);
    addSecretForms(values, credential.value);
  }
  return [...values];
}

function longestSecretBytes(secrets: readonly string[]): number {
  const encoder = new TextEncoder();
  return secrets.reduce(
    (longest, secret) => Math.max(longest, encoder.encode(secret).byteLength),
    0,
  );
}

function redact(text: string, secrets: readonly string[]): string {
  return redactSecretText(text, { knownSecretValues: secrets });
}

interface FinalizedSnippet {
  text?: string;
  truncated: boolean;
  failed: boolean;
}

function finalizeSnippet(
  snippet: BodySnippet,
  secrets: readonly string[],
): FinalizedSnippet {
  if (snippet.text === undefined) {
    return { truncated: snippet.truncated, failed: snippet.failed };
  }
  const redacted = redact(snippet.text, secrets);
  const overByteCap =
    new TextEncoder().encode(redacted).byteLength > maxEgressBodySnippetBytes;
  const truncated = snippet.truncated || overByteCap;
  const truncatedText = truncated
    ? truncateTextToBytes(redacted, maxEgressBodySnippetBytes)
    : redacted;
  const text =
    truncated && !truncatedText.endsWith(egressBodyTruncationMarker)
      ? `${truncatedText}${egressBodyTruncationMarker}`
      : truncatedText;
  return {
    ...(text === "" ? {} : { text }),
    truncated,
    failed: snippet.failed,
  };
}

/**
 * Egress proxy for intercepted sandbox hosts. It attaches per-run credentials to
 * outbound requests so the secret never enters the sandbox, then applies the
 * run's network policy to hosts without a credential. Internet access is
 * unrestricted by default; an allowlist applies only when internet is disabled.
 * Credentials are attached only to HTTPS requests to the exact registered host
 * and port; plain-HTTP requests to that host are refused.
 *
 * Recording (PRO-72): target-API hosts (`recordedTargetHosts`, from
 * `api_connection` provisionings) are recorded in full with capped, redacted
 * body snippets read from clones. Model-provider credential hosts are excluded.
 * Known registry/devtool traffic is proxied but ignored. Everything else
 * intercepted is recorded metadata-only. Recording runs in the background via
 * `waitUntil` after the response is returned; failures are logged and never
 * fail or delay the proxied request.
 */
export class SandboxEgressGateway extends WorkerEntrypoint<
  CloudflareEvaluationWorkerEnvironment,
  SandboxEgressGatewayProps
> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const startedAt = performance.now();
    const hostnames = new Set([url.hostname, url.host]);
    const credentials = this.ctx.props.credentials.filter(
      (entry) => entry.host.toLowerCase() === url.host,
    );

    if (credentials.length > 0) {
      if (url.protocol !== "https:") {
        return new Response("API connection headers are only sent over HTTPS", {
          status: 403,
        });
      }
      const headers = new Headers(request.headers);
      for (const credential of credentials) {
        headers.set(
          credential.header,
          `${credential.prefix ?? ""}${credential.value}`,
        );
      }
      const isRecordedTarget = this.ctx.props.recordedTargetHosts.some(
        (host) => host.toLowerCase() === url.host,
      );
      if (!isRecordedTarget) {
        return fetch(request, { headers, redirect: "manual" });
      }
      return this.proxyRecordedTargetApi(request, url, headers, startedAt);
    }

    const allowed =
      this.ctx.props.allowInternet ||
      this.ctx.props.allowedHosts.some((host) => hostnames.has(host));
    if (!allowed) {
      return new Response("Blocked by the sandbox egress policy", {
        status: 403,
      });
    }

    if (
      isKnownRegistryOrDevtoolEgress(
        url.hostname,
        request.headers.get("user-agent"),
      )
    ) {
      return fetch(request);
    }

    const response = await fetch(request);
    const durationMs = performance.now() - startedAt;
    this.defer(
      this.record({
        category: "external",
        interaction: {
          method: request.method.toUpperCase(),
          path: capEgressPath(
            redact(externalPath(url), secretValues(this.ctx.props.credentials)),
          ),
          statusCode: response.status,
          host: url.host,
          durationMs,
        },
      }),
    );
    return response;
  }

  private async proxyRecordedTargetApi(
    request: Request,
    url: URL,
    headers: Headers,
    startedAt: number,
  ): Promise<Response> {
    const secrets = secretValues(
      this.ctx.props.credentials.filter(
        (entry) => entry.host.toLowerCase() === url.host,
      ),
    );
    const readCap =
      maxEgressBodySnippetBytes + Math.max(0, longestSecretBytes(secrets) - 1);
    const requestContentType = request.headers.get("content-type");
    const requestSnippetPromise =
      request.body !== null && isTextLikeContentType(requestContentType)
        ? readBodySnippet(request.clone().body, requestContentType, {
            maxBytes: readCap,
          })
        : Promise.resolve<BodySnippet>({ truncated: false, failed: false });
    const response = await fetch(request, { headers, redirect: "manual" });
    const durationMs = performance.now() - startedAt;
    const responseContentType = response.headers.get("content-type");
    const responseSnippetPromise =
      response.body !== null && isTextLikeContentType(responseContentType)
        ? readBodySnippet(response.clone().body, responseContentType, {
            maxBytes: readCap,
          })
        : Promise.resolve<BodySnippet>({ truncated: false, failed: false });
    this.defer(
      (async () => {
        const [rawRequestSnippet, rawResponseSnippet] = await Promise.all([
          requestSnippetPromise,
          responseSnippetPromise,
        ]);
        const requestSnippet = finalizeSnippet(rawRequestSnippet, secrets);
        const responseSnippet = finalizeSnippet(rawResponseSnippet, secrets);
        if (
          requestSnippet.truncated ||
          responseSnippet.truncated ||
          requestSnippet.failed ||
          responseSnippet.failed
        ) {
          this.logEgress("egress.body_truncated", {
            requestTruncated: requestSnippet.truncated,
            responseTruncated: responseSnippet.truncated,
            requestSnippetFailed: requestSnippet.failed,
            responseSnippetFailed: responseSnippet.failed,
          });
        }
        await this.record({
          category: "target_api",
          interaction: {
            method: request.method.toUpperCase(),
            path: capEgressPath(redact(targetApiPath(url), secrets)),
            statusCode: response.status,
            host: url.host,
            ...(requestSnippet.text === undefined
              ? {}
              : { requestBody: requestSnippet.text }),
            ...(responseSnippet.text === undefined
              ? {}
              : { responseBody: responseSnippet.text }),
            durationMs,
          },
        });
      })(),
    );
    return response;
  }

  private defer(task: Promise<void>): void {
    const waitUntil = (
      this.ctx as { waitUntil?: (pending: Promise<unknown>) => void }
    ).waitUntil;
    if (typeof waitUntil === "function") {
      waitUntil.call(this.ctx, task);
    } else {
      void task.catch(() => undefined);
    }
  }

  private async record(record: EgressRecord): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const stub = this.env.RUN_SANDBOXES.get(
        this.env.RUN_SANDBOXES.idFromString(this.ctx.props.sandboxId),
      );
      const timeout = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), recordTimeoutMs);
      });
      const outcome = await Promise.race([
        stub.recordEgressInteraction(record),
        timeout,
      ]);
      if (outcome === "timeout") {
        this.logEgress("egress.recording_failed", {
          category: record.category,
          causeName: "TimeoutError",
        });
        return;
      }
      if (outcome === "capped") {
        this.logEgress("egress.recording_capped", {
          category: record.category,
        });
      }
    } catch (cause) {
      this.logEgress("egress.recording_failed", {
        category: record.category,
        causeName: cause instanceof Error ? cause.name : "unknown",
      });
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }

  private logEgress(
    event: string,
    fields: Record<string, string | number | boolean>,
  ): void {
    console.warn(event, {
      ...this.ctx.props.recordingScope,
      ...fields,
    });
  }
}
