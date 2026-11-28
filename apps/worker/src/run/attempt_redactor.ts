import {
  redactError,
  redactEvidenceValue,
  redactSecretText,
  type EvaluationObservedEvidence,
  type EvaluationRunAttemptResult,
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

  result(attempt: EvaluationRunAttemptResult): EvaluationRunAttemptResult {
    return {
      outcome: attempt.outcome,
      reason: this.optionalText(attempt.reason),
      failureCategory: attempt.failureCategory,
      graderId: attempt.graderId,
      graderStatus: attempt.graderStatus,
      graderExplanation: this.optionalText(attempt.graderExplanation),
      durationMs: attempt.durationMs,
      evidence: attempt.evidence.map((entry) => ({
        kind: entry.kind,
        expected: this.value(entry.expected),
        observed: this.value(entry.observed),
        artifacts: entry.artifacts,
      })),
      observedEvidence:
        attempt.observedEvidence === null
          ? null
          : this.redactObservedEvidence(attempt.observedEvidence),
    };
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

  private redactObservedEvidence(
    evidence: EvaluationObservedEvidence,
  ): EvaluationObservedEvidence {
    return {
      repository: evidence.repository,
      runtime: evidence.runtime,
      dependencies: evidence.dependencies,
      commands: evidence.commands.map((command) => ({
        ...command,
        command: this.text(command.command),
      })),
      sdkUsage: evidence.sdkUsage,
      apiInteractions: evidence.apiInteractions.map((interaction) => ({
        ...interaction,
        path: this.text(interaction.path),
      })),
      artifacts: evidence.artifacts,
      ...(evidence.artifactDiagnostics === undefined
        ? {}
        : {
            artifactDiagnostics: evidence.artifactDiagnostics.map(
              (diagnostic) => ({
                ...diagnostic,
                path: this.text(diagnostic.path),
              }),
            ),
          }),
    };
  }

  private optionalText(value: string | null): string | null {
    return value === null ? null : this.text(value);
  }
}
