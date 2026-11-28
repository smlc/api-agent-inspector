import {
  redactError,
  redactEvidenceValue,
  redactSecretText,
  type RedactedError,
} from "@api-agent-inspector/shared";

const credentialSchemePrefix = /^(?:Bearer|Basic)\s+(.+)$/i;

function secretCandidates(secretValue: string): string[] {
  const trimmed = secretValue.trim();
  const scheme = credentialSchemePrefix.exec(trimmed);
  return scheme === null ? [trimmed] : [trimmed, scheme[1]];
}

function base64Of(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

export class AttemptRedactor {
  private readonly secrets = new Set<string>();

  register(secretValue: string): void {
    for (const candidate of secretCandidates(secretValue)) {
      if (candidate !== "") {
        this.secrets.add(candidate);
      }
    }
  }

  text(value: string): string {
    return redactSecretText(value, { knownSecretValues: [...this.secrets] });
  }

  value<T>(value: T): T {
    return redactEvidenceValue(value, { knownSecretValues: [...this.secrets] });
  }

  error(cause: unknown): RedactedError {
    return redactError(cause, { knownSecretValues: [...this.secrets] });
  }

  encodedForms(): string[] {
    return [...this.secrets].flatMap((secret) => [
      encodeURIComponent(secret),
      base64Of(secret),
    ]);
  }
}
