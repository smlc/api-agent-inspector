/// <reference types="node" />
import { execFileSync, spawn } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  EnvironmentHandle,
  ExecOptions,
  ExecResult,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentRunInput } from "./index.js";
import {
  CodexAgentHarness,
  buildCodexExecCommand,
  codexApiKeyPlaceholder,
  codexExecFlags,
  codexStatusFromExitCode,
  parseCodexUsage,
  shellQuote,
} from "./codex_harness.js";

const environment = { id: "environment-1" } as EnvironmentHandle;

class LocalExecutionEnvironment implements ExecutionEnvironment {
  constructor(private readonly binDirectory: string) {}

  assertResourceLimitsSupported(): void {}

  async create(): Promise<EnvironmentHandle> {
    throw new Error("create is not used by the harness");
  }

  async writeFile(): Promise<void> {
    throw new Error("writeFile is not used by the harness");
  }

  async readFile(): Promise<Uint8Array> {
    throw new Error("readFile is not used by the harness");
  }

  async collectArtifacts(): Promise<never[]> {
    return [];
  }

  async readEgressRecords() {
    return { records: [], droppedTargetApi: 0, droppedExternal: 0 };
  }

  async destroy(): Promise<void> {}

  async exec(
    _environment: EnvironmentHandle,
    command: string,
    options: ExecOptions = {},
  ): Promise<ExecResult> {
    return runInShell(command, {
      cwd: options.cwd ?? process.cwd(),
      env: {
        ...options.env,
        PATH: `${this.binDirectory}:${process.env.PATH ?? ""}`,
      },
      ...(options.timeoutMs === undefined
        ? {}
        : { timeoutMs: options.timeoutMs }),
    });
  }
}

function runInShell(
  command: string,
  options: {
    cwd: string;
    env: Record<string, string | undefined>;
    timeoutMs?: number;
  },
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const child = spawn("sh", ["-c", command], {
      cwd: options.cwd,
      env: options.env,
      detached: true,
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);

    const timer =
      options.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            timedOut = true;
            if (child.pid !== undefined) {
              process.kill(-child.pid, "SIGKILL");
            }
          }, options.timeoutMs);

    child.on("close", (code) => {
      if (timer !== undefined) clearTimeout(timer);
      resolve({
        exitCode: timedOut ? 124 : (code ?? 1),
        stdout,
        stderr,
        durationMs: Date.now() - startedAt,
      });
    });
  });
}

const fakeCodex = `#!/bin/sh
record="$HARNESS_RECORD_DIR"
printf '%s\\n' "$@" > "$record/argv"
pwd > "$record/cwd"
env > "$record/env"
cat > "$record/stdin"
if [ -n "$HARNESS_SLEEP" ]; then sleep "$HARNESS_SLEEP"; fi
printf '%s\\n' '{"type":"thread.started"}'
printf '%s\\n' '{"type":"turn.completed","usage":{"input_tokens":11,"output_tokens":7}}'
`;

describe("codex harness", () => {
  let root: string;
  let binDirectory: string;
  let workspace: string;
  let recordDirectory: string;
  let execution: LocalExecutionEnvironment;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "codex-harness-"));
    binDirectory = join(root, "bin");
    workspace = join(root, "workspace");
    recordDirectory = join(root, "record");
    await Promise.all([
      mkdir(binDirectory, { recursive: true }),
      mkdir(workspace, { recursive: true }),
      mkdir(recordDirectory, { recursive: true }),
    ]);
    await writeFile(join(binDirectory, "codex"), fakeCodex, { mode: 0o755 });
    await writeFile(join(workspace, "TASK.md"), "Create a resource\n");
    execution = new LocalExecutionEnvironment(binDirectory);
  });

  afterEach(async () => {
    delete process.env.HARNESS_PARENT_SECRET;
    await rm(root, { recursive: true, force: true });
  });

  function input(overrides: Partial<AgentRunInput> = {}): AgentRunInput {
    return {
      agentId: "codex",
      taskKey: "core.create-resource",
      instructions: "Create a resource",
      workingDirectory: workspace,
      instructionsPath: join(workspace, "TASK.md"),
      environment,
      execution,
      timeoutMs: 5_000,
      environmentVariables: { HARNESS_RECORD_DIR: recordDirectory },
      ...overrides,
    };
  }

  async function recorded(name: string): Promise<string[]> {
    return (await readFile(join(recordDirectory, name), "utf8")).split("\n");
  }

  describe("command builder", () => {
    it("quotes paths with spaces, quotes, substitutions, and backticks", () => {
      const path = `/workspace dir/it's $(touch pwned) \`touch pwned\``;
      const quoted = shellQuote(path);

      const roundTripped = execFileSync("sh", ["-c", `printf %s ${quoted}`], {
        encoding: "utf8",
      });

      expect(roundTripped).toBe(path);
    });

    it("builds one constant flag list and reads instructions on stdin", () => {
      expect(
        buildCodexExecCommand({ instructionsPath: "/workspace/TASK.md" }),
      ).toBe(
        `cat '/workspace/TASK.md' | codex exec --sandbox danger-full-access --json --ephemeral --ignore-user-config --skip-git-repo-check -`,
      );
      expect(codexExecFlags).toEqual([
        "--sandbox",
        "danger-full-access",
        "--json",
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
      ]);
    });

    it("pins the selected model and reasoning effort", () => {
      expect(
        buildCodexExecCommand({
          instructionsPath: "/workspace/TASK.md",
          model: "gpt-5",
          reasoningEffort: "high",
        }),
      ).toContain("--model 'gpt-5' --config 'model_reasoning_effort=high'");
    });

    it("puts a path with spaces into one argument", () => {
      const path = "/workspace/my app/TASK file.md";
      const command = buildCodexExecCommand({ instructionsPath: path });

      expect(command.startsWith(`cat ${shellQuote(path)} |`)).toBe(true);
      expect(command).not.toContain(`${path} `);
    });
  });

  describe("usage and status mapping", () => {
    it("returns the usage of the last turn.completed event", () => {
      const stdout = [
        '{"type":"thread.started"}',
        '{"type":"turn.completed","usage":{"input_tokens":1,"output_tokens":2}}',
        '{"type":"turn.completed","usage":{"input_tokens":11,"output_tokens":7}}',
      ].join("\n");

      expect(parseCodexUsage(stdout)).toEqual({
        inputTokens: 11,
        outputTokens: 7,
      });
    });

    it("skips malformed and truncated lines", () => {
      const stdout = [
        "not json",
        '{"type":"turn.completed","usage":{"input_tokens":3,"output_tok',
        '{"type":"turn.completed"}',
      ].join("\n");

      expect(parseCodexUsage(stdout)).toBeUndefined();
    });

    it("omits usage when no turn.completed event exists", () => {
      expect(parseCodexUsage('{"type":"thread.started"}')).toBeUndefined();
    });

    it("maps exit codes", () => {
      expect(codexStatusFromExitCode(0)).toBe("completed");
      expect(codexStatusFromExitCode(124)).toBe("timed_out");
      expect(codexStatusFromExitCode(1)).toBe("failed");
      expect(codexStatusFromExitCode(2)).toBe("failed");
    });
  });

  describe("run", () => {
    it("runs codex with argv, cwd, stdin, and the placeholder key", async () => {
      const result = await new CodexAgentHarness().run(input());

      expect(await recorded("argv")).toEqual([
        "exec",
        "--sandbox",
        "danger-full-access",
        "--json",
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "-",
        "",
      ]);
      expect(await realpath((await recorded("cwd"))[0] ?? "")).toBe(
        await realpath(workspace),
      );
      expect((await recorded("stdin"))[0]).toBe("Create a resource");

      const env = await recorded("env");
      expect(env).toContain(`CODEX_API_KEY=${codexApiKeyPlaceholder}`);

      expect(result).toMatchObject({
        agentId: "codex",
        status: "completed",
        exitCode: 0,
        usage: { inputTokens: 11, outputTokens: 7 },
      });
      expect(result.stdout).toContain('"type":"turn.completed"');
    });

    it("does not leak the parent environment into the run", async () => {
      process.env.HARNESS_PARENT_SECRET = "parent-secret";

      await new CodexAgentHarness().run(input());

      const env = await recorded("env");
      expect(env.some((entry) => entry.includes("parent-secret"))).toBe(false);
    });

    it("reports timed_out when the wrapper returns 124", async () => {
      const result = await new CodexAgentHarness().run(
        input({
          timeoutMs: 150,
          environmentVariables: {
            HARNESS_RECORD_DIR: recordDirectory,
            HARNESS_SLEEP: "2",
          },
        }),
      );

      expect(result.status).toBe("timed_out");
      expect(result.exitCode).toBe(124);
    });

    it("propagates an exec failure", async () => {
      const harness = new CodexAgentHarness();

      await expect(
        harness.run(
          input({
            execution: {
              ...execution,
              exec: async () => {
                throw new Error("sandbox unavailable");
              },
            } as unknown as ExecutionEnvironment,
          }),
        ),
      ).rejects.toThrow("sandbox unavailable");
    });
  });
});
