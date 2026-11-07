export interface ApiConnectionHeaderInput {
  name: string;
  value: string;
}

export interface ApiConnectionHeaderFieldErrors {
  name?: string;
  value?: string;
}

export type ApiConnectionSandboxUrlResult =
  { ok: true; url: URL } | { ok: false; reason: "malformed" | "unsupported" };

export const apiConnectionHeaderValueMaxLength = 2000;

const headerNamePattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const reservedHeaderNames = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "trailer",
  "te",
  "upgrade",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
]);

export function isReservedApiConnectionHeaderName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    reservedHeaderNames.has(lower) ||
    lower.startsWith("proxy-") ||
    lower.startsWith("sec-")
  );
}

export function checkApiConnectionHeader(
  name: string,
  value: string,
  seenNames: Set<string>,
): ApiConnectionHeaderFieldErrors {
  const errors: ApiConnectionHeaderFieldErrors = {};

  if (!headerNamePattern.test(name)) {
    errors.name = "Use a valid HTTP header name, without spaces.";
  } else if (isReservedApiConnectionHeaderName(name)) {
    errors.name = "This header is reserved for the gateway.";
  } else if (seenNames.has(name.toLowerCase())) {
    errors.name = "Header names must be unique, regardless of casing.";
  } else {
    seenNames.add(name.toLowerCase());
  }

  if (
    value &&
    (/[\r\n\0]/.test(value) || value.length > apiConnectionHeaderValueMaxLength)
  ) {
    errors.value = `Header values must be one line of up to ${apiConnectionHeaderValueMaxLength} characters.`;
  }

  return errors;
}

export function parseApiConnectionSandboxUrl(
  value: string,
): ApiConnectionSandboxUrlResult {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    return { ok: false, reason: "unsupported" };
  }
  return { ok: true, url };
}
