import type {
  AgentHarness,
  AgentRunInput,
  AgentRunResult,
} from "@api-agent-inspector/agents";

export const builtinInstructionsPath = "/workspace/TASK.md";
export const builtinHelloWorldCommand = "echo hello world";

export class BuiltinHelloWorldHarness implements AgentHarness {
  async run(input: AgentRunInput): Promise<AgentRunResult> {
    const instructions = new TextDecoder().decode(
      await input.execution.readFile(
        input.environment,
        builtinInstructionsPath,
      ),
    );
    const result = await input.execution.exec(
      input.environment,
      builtinHelloWorldCommand,
      { cwd: "/workspace", timeoutMs: input.timeoutMs },
    );

    return {
      agentId: input.agentId,
      status: result.exitCode === 0 ? "completed" : "failed",
      exitCode: result.exitCode,
      stdout: `${instructions}\n${result.stdout}`,
      stderr: result.stderr,
      durationMs: result.durationMs,
    };
  }
}
