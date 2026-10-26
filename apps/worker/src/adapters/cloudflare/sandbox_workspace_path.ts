export const WORKSPACE = "/workspace";

export function normalizeWorkspacePath(
  path: string,
  allowRoot = false,
): string {
  if (path.length === 0 || path.includes("\0")) {
    throw new Error("Invalid sandbox path");
  }

  const segments = path.startsWith("/") ? [] : ["workspace"];
  for (const segment of path.split("/")) {
    if (segment.length === 0 || segment === ".") {
      continue;
    }
    if (segment === "..") {
      if (segments.length <= 1) {
        throw new Error("Sandbox path is outside the workspace");
      }
      segments.pop();
      continue;
    }
    segments.push(segment);
  }

  if (segments[0] !== "workspace" || (!allowRoot && segments.length === 1)) {
    throw new Error("Sandbox path is outside the workspace");
  }

  return `/${segments.join("/")}`;
}
