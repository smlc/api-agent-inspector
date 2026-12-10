import {
  resolveWorkingDirectory,
  resolveWorkspacePath,
  translateWorkspacePathError,
} from "@api-agent-inspector/execution";
import type {
  EnvironmentHandle,
  EnvironmentManifest,
  ExecutionEnvironment,
} from "@api-agent-inspector/execution";
import { redactSecretText } from "@api-agent-inspector/shared";

export const defaultSetupCommandTimeoutMs = 120_000;

export type EnvironmentMaterializationErrorCategory =
  "invalid_path" | "setup_command_failed";

export class EnvironmentMaterializationError extends Error {
  constructor(
    readonly category: EnvironmentMaterializationErrorCategory,
    readonly detail: string | null = null,
    readonly setupCommands: readonly MaterializedSetupCommand[] = [],
  ) {
    super(`Environment materialization failed: ${category}`);
    this.name = "EnvironmentMaterializationError";
  }
}

export interface MaterializedSetupCommand {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface EnvironmentMaterialization {
  workingDirectory: string;
  instructionsPath: string;
  writtenPaths: string[];
  setupCommands: MaterializedSetupCommand[];
}

export interface MaterializeEnvironmentInput {
  execution: ExecutionEnvironment;
  environment: EnvironmentHandle;
  manifest: EnvironmentManifest;
  setupCommandTimeoutMs?: number;
  redactText?: (text: string) => string;
}

export async function materializeEnvironment(
  input: MaterializeEnvironmentInput,
): Promise<EnvironmentMaterialization> {
  const { execution, environment, manifest } = input;
  const redactText = input.redactText ?? redactSecretText;
  const workingDirectory = invalidPathAsMaterializationError(() =>
    resolveWorkingDirectory(manifest.repository.workingDirectory),
  );

  const writtenPaths: string[] = [];
  if (manifest.repository.kind === "inline") {
    for (const file of manifest.repository.files) {
      const path = invalidPathAsMaterializationError(() =>
        resolveWorkspacePath(workingDirectory, file.path),
      );
      await execution.writeFile(environment, path, file.content);
      writtenPaths.push(path);
    }
  }

  const instructionsPath = invalidPathAsMaterializationError(() =>
    resolveWorkspacePath(workingDirectory, manifest.task.instructionsPath),
  );
  await execution.writeFile(
    environment,
    instructionsPath,
    manifest.task.scenario,
  );
  writtenPaths.push(instructionsPath);

  const setupCommands: MaterializedSetupCommand[] = [];
  try {
    for (const [index, command] of manifest.task.setupCommands.entries()) {
      const result = await execution.exec(environment, command, {
        cwd: workingDirectory,
        timeoutMs: input.setupCommandTimeoutMs ?? defaultSetupCommandTimeoutMs,
      });
      const stdout = redactText(result.stdout);
      const stderr = redactText(result.stderr);
      setupCommands.push({
        command,
        exitCode: result.exitCode,
        stdout,
        stderr,
        durationMs: result.durationMs,
      });

      if (result.exitCode !== 0) {
        throw new EnvironmentMaterializationError(
          "setup_command_failed",
          `setupCommands[${index}] exited with ${result.exitCode}: ${
            firstLine(stderr) || firstLine(stdout) || "no output"
          }`,
          [...setupCommands],
        );
      }
    }
  } catch (cause) {
    if (!(cause instanceof EnvironmentMaterializationError)) {
      attachSetupCommands(cause, [...setupCommands]);
    }
    throw cause;
  }

  return { workingDirectory, instructionsPath, writtenPaths, setupCommands };
}

function attachSetupCommands(
  cause: unknown,
  records: readonly MaterializedSetupCommand[],
): void {
  if (cause === null || typeof cause !== "object") {
    return;
  }
  try {
    Object.defineProperty(cause, "setupCommands", {
      value: records,
      configurable: true,
    });
  } catch {
    // Keep the original error when it cannot carry the records.
  }
}

function invalidPathAsMaterializationError<T>(resolve: () => T): T {
  return translateWorkspacePathError(
    resolve,
    (detail) => new EnvironmentMaterializationError("invalid_path", detail),
  );
}

function firstLine(value: string): string {
  const [line = ""] = value.trim().split(/\r?\n/);
  return line.trim();
}
