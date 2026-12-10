import type {
  EgressRecord,
  EgressRecordCategory,
} from "@api-agent-inspector/execution";
import type { ObservedApiInteraction } from "@api-agent-inspector/shared";

export const maxEgressBodySnippetBytes = 4096;
export const maxTargetApiEgressRecords = 500;
export const maxExternalEgressRecords = 1000;
export const maxTotalEgressRecordedBytes = 2 * 1024 * 1024;
export const egressBodyTruncationMarker = "…[truncated]";

export type EgressRecordOutcome = "recorded" | "capped";

export interface EgressRecordCounts {
  targetApi: number;
  external: number;
  totalBytes: number;
}

const encoder = new TextEncoder();

export function egressRecordByteSize(
  interaction: ObservedApiInteraction,
): number {
  return (
    (interaction.requestBody === undefined
      ? 0
      : encoder.encode(interaction.requestBody).byteLength) +
    (interaction.responseBody === undefined
      ? 0
      : encoder.encode(interaction.responseBody).byteLength)
  );
}

export function admitEgressRecord(
  counts: EgressRecordCounts,
  record: EgressRecord,
): EgressRecordOutcome {
  const categoryLimit =
    record.category === "target_api"
      ? maxTargetApiEgressRecords
      : maxExternalEgressRecords;
  const categoryCount =
    record.category === "target_api" ? counts.targetApi : counts.external;
  if (categoryCount >= categoryLimit) {
    return "capped";
  }
  if (
    counts.totalBytes + egressRecordByteSize(record.interaction) >
    maxTotalEgressRecordedBytes
  ) {
    return "capped";
  }
  return "recorded";
}

const knownRegistryHosts = new Set([
  "registry.npmjs.org",
  "registry.yarnpkg.com",
  "registry.npmmirror.com",
  "pypi.org",
  "files.pythonhosted.org",
  "proxy.golang.org",
  "sum.golang.org",
  "repo.maven.apache.org",
  "repo1.maven.org",
  "plugins.gradle.org",
  "services.gradle.org",
  "api.nuget.org",
  "www.nuget.org",
  "crates.io",
  "index.crates.io",
  "static.crates.io",
  "rubygems.org",
  "index.rubygems.org",
  "registry-1.docker.io",
  "auth.docker.io",
  "production.cloudflare.docker.com",
  "codeload.github.com",
  "objects.githubusercontent.com",
  "archive.ubuntu.com",
  "security.ubuntu.com",
  "deb.debian.org",
  "dl-cdn.alpinelinux.org",
  "download.opensuse.org",
]);

const devtoolUserAgentPattern =
  /^(?:git|npm|pnpm|yarn|pip|poetry|uv|conda|cargo)\//i;

export function isKnownRegistryOrDevtoolEgress(
  hostname: string,
  userAgent: string | null,
): boolean {
  if (knownRegistryHosts.has(hostname.toLowerCase())) {
    return true;
  }
  return userAgent !== null && devtoolUserAgentPattern.test(userAgent.trim());
}

const sensitiveQueryKeyParts = new Set([
  "key",
  "token",
  "secret",
  "password",
  "passwd",
  "credential",
  "credentials",
  "signature",
  "sig",
  "session",
  "auth",
  "code",
]);

function isSensitiveQueryKey(rawKey: string): boolean {
  let key = rawKey;
  try {
    key = decodeURIComponent(rawKey.replaceAll("+", " "));
  } catch {
    // Keep the raw key when it is not valid percent-encoding.
  }
  return key
    .toLowerCase()
    .split(/[_-]/)
    .some((part) => sensitiveQueryKeyParts.has(part));
}

export function targetApiPath(url: URL): string {
  if (url.search === "") {
    return url.pathname;
  }
  const pairs = url.search
    .slice(1)
    .split("&")
    .map((pair) => {
      const separator = pair.indexOf("=");
      const rawKey = separator === -1 ? pair : pair.slice(0, separator);
      return isSensitiveQueryKey(rawKey) ? `${rawKey}=[REDACTED]` : pair;
    });
  return `${url.pathname}?${pairs.join("&")}`;
}

export const maxEgressPathLength = 2048;

export function capEgressPath(path: string): string {
  if (path.length <= maxEgressPathLength) {
    return path;
  }
  return `${path.slice(0, maxEgressPathLength)}${egressBodyTruncationMarker}`;
}

export function truncateTextToBytes(text: string, maxBytes: number): string {
  const bytes = encoder.encode(text);
  if (bytes.byteLength <= maxBytes) {
    return text;
  }
  const decoded = new TextDecoder("utf-8").decode(bytes.subarray(0, maxBytes));
  return `${decoded.replace(/�+$/, "")}${egressBodyTruncationMarker}`;
}

export function externalPath(url: URL): string {
  const entries = [...url.searchParams.entries()];
  if (entries.length === 0) {
    return url.pathname;
  }
  const masked = entries.map(([key]) => `${key}=***`).join("&");
  return `${url.pathname}?${masked}`;
}

export function splitEgressRecords(records: readonly EgressRecord[]): {
  apiInteractions: ObservedApiInteraction[];
  external: ObservedApiInteraction[];
} {
  const apiInteractions: ObservedApiInteraction[] = [];
  const external: ObservedApiInteraction[] = [];
  for (const record of records) {
    if (record.category === "target_api") {
      apiInteractions.push(record.interaction);
    } else {
      external.push(record.interaction);
    }
  }
  return { apiInteractions, external };
}

export type { EgressRecordCategory };

const textContentTypes = new Set([
  "application/json",
  "application/xml",
  "application/javascript",
  "application/x-javascript",
  "application/x-www-form-urlencoded",
  "application/graphql",
]);

export function isTextLikeContentType(contentType: string | null): boolean {
  if (contentType === null) {
    return true;
  }
  const normalized = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  return (
    normalized === "" ||
    normalized.startsWith("text/") ||
    textContentTypes.has(normalized) ||
    normalized.endsWith("+json") ||
    normalized.endsWith("+xml")
  );
}

export interface BodySnippet {
  text?: string;
  truncated: boolean;
  failed: boolean;
}

export interface ReadBodySnippetOptions {
  maxBytes?: number;
  readTimeoutMs?: number;
}

async function readWithTimeout<T>(
  read: Promise<T>,
  timeoutMs: number,
): Promise<T | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeoutMs);
  });
  try {
    return await Promise.race([read, timeout]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function readBodySnippet(
  body: ReadableStream<Uint8Array> | null,
  contentType: string | null,
  options: ReadBodySnippetOptions = {},
): Promise<BodySnippet> {
  if (body === null || !isTextLikeContentType(contentType)) {
    return { truncated: false, failed: false };
  }
  const maxBytes = options.maxBytes ?? maxEgressBodySnippetBytes;
  const readTimeoutMs = options.readTimeoutMs ?? 100;
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let keptBytes = 0;
  let truncated = false;
  try {
    for (;;) {
      const result = await readWithTimeout(reader.read(), readTimeoutMs);
      if (result === "timeout") {
        truncated = true;
        void reader.cancel().catch(() => undefined);
        break;
      }
      if (result.done) {
        break;
      }
      const value = result.value;
      if (keptBytes + value.byteLength > maxBytes) {
        truncated = true;
        const remaining = maxBytes - keptBytes;
        if (remaining > 0) {
          chunks.push(value.subarray(0, remaining));
          keptBytes += remaining;
        }
        void reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
      keptBytes += value.byteLength;
    }
  } catch {
    return { truncated, failed: true };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The stream may already be released or closed.
    }
  }

  const bytes = new Uint8Array(keptBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let text: string | undefined;
  for (let trim = 0; trim <= 3 && text === undefined; trim += 1) {
    if (trim > 0 && !truncated) {
      break;
    }
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        bytes.subarray(0, bytes.byteLength - trim),
      );
    } catch {
      // A cut inside a multibyte character needs the trailing bytes dropped.
    }
  }
  if (text === undefined) {
    return { truncated, failed: true };
  }
  if (text === "") {
    return { truncated, failed: false };
  }
  return {
    text: truncated ? `${text}${egressBodyTruncationMarker}` : text,
    truncated,
    failed: false,
  };
}
