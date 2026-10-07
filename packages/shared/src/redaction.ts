export interface SecretRedactionOptions {
  knownSecretValues?: ReadonlyArray<string>;
  secretEnvironmentVariableNames?: ReadonlyArray<string>;
  patterns?: ReadonlyArray<RegExp>;
}

export interface RedactedError {
  name: string;
  message: string;
  stack?: string;
}

const sensitiveFieldName =
  /(?:api[_-]?key|authorization|credential|password|refresh[_-]?token|secret|token)/i;

const valuePattern = `(?:\\[[^\\]\\r\\n]*\\]|"(?:[^"\\r\\n]*)"|'(?:[^'\\r\\n]*)'|[^\\s,;"'&}]+)`;

const authorizationValue = new RegExp(
  `(\\b(?:authorization|proxy-authorization)\\b["']?\\s*[:=]\\s*)(?:(Bearer|Basic)\\s+${valuePattern}|${valuePattern})`,
  "gi",
);

const secretAssignment = new RegExp(
  `(\\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|refresh[_-]?token|secret|token)\\b["']?\\s*[:=]\\s*)${valuePattern}`,
  "gi",
);

function replaceKnownSecrets(
  text: string,
  knownSecretValues: ReadonlyArray<string>,
): string {
  return [...new Set(knownSecretValues.map((secret) => secret.trim()).filter(Boolean))]
    .sort((left, right) => right.length - left.length)
    .reduce((result, secret) => result.split(secret).join("[REDACTED]"), text);
}

export function redactSecretText(
  text: string,
  options: SecretRedactionOptions = {},
): string {
  let redacted = replaceKnownSecrets(text, options.knownSecretValues ?? []);

  redacted = redacted.replace(
    authorizationValue,
    (_match, prefix: string, scheme?: string) =>
      `${prefix}${scheme === undefined ? "" : `${scheme} `}[REDACTED]`,
  );
  redacted = redacted.replace(secretAssignment, "$1[REDACTED]");

  for (const pattern of options.patterns ?? []) {
    const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
    redacted = redacted.replace(new RegExp(pattern.source, flags), "[REDACTED]");
  }

  return redacted;
}

export function redactEnvironmentVariables(
  environment: Readonly<Record<string, string>>,
  options: SecretRedactionOptions = {},
): Record<string, string> {
  const secretNames = new Set(
    (options.secretEnvironmentVariableNames ?? []).map((name) => name.toUpperCase()),
  );

  return Object.fromEntries(
    Object.entries(environment).map(([name, value]) => [
      name,
      secretNames.has(name.toUpperCase()) || sensitiveFieldName.test(name)
        ? "[REDACTED]"
        : redactSecretText(value, options),
    ]),
  );
}

export function redactEvidenceValue<T>(
  value: T,
  options: SecretRedactionOptions = {},
): T {
  if (typeof value === "string") {
    return redactSecretText(value, options) as T;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactEvidenceValue(item, options)) as T;
  }

  if (typeof value !== "object" || value === null) {
    return value;
  }

  if (value instanceof Uint8Array) {
    throw new TypeError(
      "Binary evidence must be sanitized by a media-aware processor before persistence",
    );
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      sensitiveFieldName.test(key)
        ? "[REDACTED]"
        : redactEvidenceValue(child, options),
    ]),
  ) as T;
}

export function redactError(
  error: unknown,
  options: SecretRedactionOptions = {},
): RedactedError {
  if (error instanceof Error) {
    return {
      name: redactSecretText(error.name, options),
      message: redactSecretText(error.message, options),
      ...(error.stack === undefined
        ? {}
        : { stack: redactSecretText(error.stack, options) }),
    };
  }

  return {
    name: "Error",
    message: redactSecretText(String(error), options),
  };
}
