export class WorkspacePathError extends Error {
  constructor(readonly detail: string) {
    super(detail);
    this.name = "WorkspacePathError";
  }
}

export function translateWorkspacePathError<T>(
  resolve: () => T,
  translate: (detail: string) => Error,
): T {
  try {
    return resolve();
  } catch (error) {
    if (error instanceof WorkspacePathError) {
      throw translate(error.detail);
    }
    throw error;
  }
}

export function resolveWorkingDirectory(workingDirectory: string): string {
  if (!workingDirectory.startsWith("/")) {
    throw new WorkspacePathError("working directory must be an absolute path");
  }

  const segments = canonicalSegments(workingDirectory);
  if (segments.length === 0) {
    throw new WorkspacePathError(
      "working directory must not be the filesystem root",
    );
  }

  return `/${segments.join("/")}`;
}

export function resolveWorkspacePath(
  workingDirectory: string,
  path: string,
): string {
  if (path.length === 0 || path.includes("\0")) {
    throw new WorkspacePathError("path is empty or contains a null byte");
  }

  const base = canonicalSegments(workingDirectory);
  const candidate = path.startsWith("/")
    ? canonicalSegments(path)
    : [...base, ...canonicalSegments(path)];
  const insideBase =
    candidate.length > base.length &&
    base.every((segment, index) => candidate[index] === segment);

  if (!insideBase) {
    throw new WorkspacePathError(`path is outside the workspace: ${path}`);
  }

  return `/${candidate.join("/")}`;
}

function canonicalSegments(path: string): string[] {
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (segments.length === 0) {
        throw new WorkspacePathError(`path escapes the workspace: ${path}`);
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments;
}
