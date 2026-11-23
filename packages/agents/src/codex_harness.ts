import type { ExecResult } from "@api-agent-inspector/execution";
import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
  AgentRunStatus,
} from "./index.js";
import { providerCredentialSpecs } from "./provider_credentials.js";

export const codexExecutable = "codex";

/**
 * Non-secret placeholder exported to the CLI. The egress gateway overwrites the
 * Authorization header for the model host, so the real key never enters the
 * sandbox (D1).
 */
export const codexApiKeyPlaceholder = providerCredentialSpecs.codex.placeholder;

export const codexExecFlags = [
  "--sandbox",
  "danger-full-access",
  "--json",
  "--ephemeral",
  "--ignore-user-config",
  "--skip-git-repo-check",
] as const;

const timeoutExitCode = 124;

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function buildCodexExecCommand(input: {
  instructionsPath: string;
  model?: string;
  reasoningEffort?: string;
}): string {
  const profileFlags = [
    ...(input.model ? ["--model", shellQuote(input.model)] : []),
    ...(input.reasoningEffort
      ? [
          "--config",
          shellQuote(`model_reasoning_effort=${input.reasoningEffort}`),
        ]
      : []),
  ];
  return [
    `cat ${shellQuote(input.instructionsPath)}`,
    "|",
    codexExecutable,
    "exec",
    ...codexExecFlags,
    ...profileFlags,
    "-",
  ].join(" ");
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function tokenCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

export function parseCodexUsage(
  stdout: string,
): AgentRunResult["usage"] | undefined {
  let usage: AgentRunResult["usage"];
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") continue;

    let event: unknown;
    try {
      event = JSON.parse(trimmed);
    } catch {
      continue;
    }

    const record = asRecord(event);
    if (record?.type !== "turn.completed") continue;
    const payload = asRecord(record.usage);
    if (payload === undefined) continue;

    const inputTokens = tokenCount(payload.input_tokens);
    const outputTokens = tokenCount(payload.output_tokens);
    usage = {
      ...(inputTokens === undefined ? {} : { inputTokens }),
      ...(outputTokens === undefined ? {} : { outputTokens }),
    };
  }
  return usage;
}

export function codexStatusFromExitCode(exitCode: number): AgentRunStatus {
  if (exitCode === 0) return "completed";
  if (exitCode === timeoutExitCode) return "timed_out";
  return "failed";
}

/**
 * The orchestrator interrupts through Effect, so a run never reports cancelled
 * from the harness itself; the wrapper's 124 timeout is the only stop signal.
 */
export class CodexAgentHarness implements AgentHarness {
  async run(input: AgentRunInput): Promise<AgentRunResult> {
    const result: ExecResult = await input.execution.exec(
      input.environment,
      buildCodexExecCommand({
        instructionsPath: input.instructionsPath,
        ...input.agentProfile,
      }),
      {
        cwd: input.workingDirectory,
        env: {
          ...input.environmentVariables,
          [providerCredentialSpecs.codex.environmentVariable]:
            codexApiKeyPlaceholder,
        },
        timeoutMs: input.timeoutMs,
      },
    );

    const usage = parseCodexUsage(result.stdout);
    return {
      agentId: input.agentId,
      status: codexStatusFromExitCode(result.exitCode),
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      durationMs: result.durationMs,
      ...(usage === undefined ? {} : { usage }),
    };
  }
}
