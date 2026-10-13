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
}

export async function materializeEnvironment(
  input: MaterializeEnvironmentInput,
): Promise<EnvironmentMaterialization> {
  const { execution, environment, manifest } = input;
  const workingDirectory = resolveWorkingDirectory(
    manifest.repository.workingDirectory,
  );

  const writtenPaths: string[] = [];
  if (manifest.repository.kind === "inline") {
    for (const file of manifest.repository.files) {
      const path = resolveWorkspacePath(workingDirectory, file.path);
      await execution.writeFile(environment, path, file.content);
      writtenPaths.push(path);
    }
  }

  const instructionsPath = resolveWorkspacePath(
    workingDirectory,
    manifest.task.instructionsPath,
  );
  await execution.writeFile(
    environment,
    instructionsPath,
    manifest.task.scenario,
  );
  writtenPaths.push(instructionsPath);

  const setupCommands: MaterializedSetupCommand[] = [];
  for (const [index, command] of manifest.task.setupCommands.entries()) {
    const result = await execution.exec(environment, command, {
      cwd: workingDirectory,
      timeoutMs: input.setupCommandTimeoutMs ?? defaultSetupCommandTimeoutMs,
    });
    const stdout = redactSecretText(result.stdout);
    const stderr = redactSecretText(result.stderr);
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
        `setupCommands[${index}] "${command}" exited with ${result.exitCode}: ${
          firstLine(stderr) || firstLine(stdout) || "no output"
        }`,
      );
    }
  }

  return { workingDirectory, instructionsPath, writtenPaths, setupCommands };
}

function resolveWorkingDirectory(workingDirectory: string): string {
  if (!workingDirectory.startsWith("/")) {
    throw new EnvironmentMaterializationError(
      "invalid_path",
      "working directory must be an absolute path",
    );
  }

  const segments = canonicalSegments(workingDirectory);
  if (segments.length === 0) {
    throw new EnvironmentMaterializationError(
      "invalid_path",
      "working directory must not be the filesystem root",
    );
  }

  return `/${segments.join("/")}`;
}

function resolveWorkspacePath(workingDirectory: string, path: string): string {
  if (path.length === 0 || path.includes("\0")) {
    throw new EnvironmentMaterializationError(
      "invalid_path",
      "path is empty or contains a null byte",
    );
  }

  const base = canonicalSegments(workingDirectory);
  const candidate = path.startsWith("/")
    ? canonicalSegments(path)
    : [...base, ...canonicalSegments(path)];
  const insideBase =
    candidate.length > base.length &&
    base.every((segment, index) => candidate[index] === segment);

  if (!insideBase) {
    throw new EnvironmentMaterializationError(
      "invalid_path",
      `path is outside the workspace: ${path}`,
    );
  }

  return `/${candidate.join("/")}`;
}

function canonicalSegments(path: string): string[] {
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) {
        throw new EnvironmentMaterializationError(
          "invalid_path",
          `path escapes the workspace: ${path}`,
        );
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments;
}

function firstLine(value: string): string {
  const [line = ""] = value.trim().split(/\r?\n/);
  return line.trim();
}
