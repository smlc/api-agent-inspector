import type {
  Grader,
  GraderInput,
  GraderResult,
} from "@api-agent-inspector/graders";
import { builtinGraderId } from "./builtin_task_catalog.js";

export class BuiltinHelloWorldGrader implements Grader {
  async run(input: GraderInput): Promise<GraderResult> {
    const passed =
      input.agentResult.status === "completed" &&
      input.agentResult.exitCode === 0;

    return {
      graderId: builtinGraderId,
      status: passed ? "pass" : "fail",
      expected: { status: "completed", exitCode: 0 },
      observed: {
        status: input.agentResult.status,
        exitCode: input.agentResult.exitCode,
      },
      values: {},
      durationMs: 0,
      failureCategory: passed ? null : "agent",
      evidence: [
        {
          kind: "agent_run",
          expected: { exitCode: 0 },
          observed: {
            exitCode: input.agentResult.exitCode,
            stdout: input.agentResult.stdout,
          },
          artifacts: [],
        },
      ],
      explanation: passed
        ? "hello world command completed in the sandbox"
        : "hello world command did not complete",
    };
  }
}
