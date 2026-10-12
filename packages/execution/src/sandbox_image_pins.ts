import type { ImmutableVersionPin } from "@api-agent-inspector/shared";

export interface SandboxImageBuildVars {
  GO_VERSION: string;
  NODE_VERSION: string;
  CLAUDE_CODE_VERSION: string;
  CODEX_VERSION: string;
}

export interface SandboxImagePins {
  buildVars: SandboxImageBuildVars;
  sandboxShimImage: string;
}

export const SANDBOX_IMAGE_PINS = {
  buildVars: {
    GO_VERSION: "1.24.0",
    NODE_VERSION: "24.21.0",
    CLAUDE_CODE_VERSION: "2.1.296",
    CODEX_VERSION: "0.162.1",
  },
  sandboxShimImage: "docker.io/cloudflare/sandbox:1.0.0",
} as const satisfies SandboxImagePins;

export function parseGoVersion(installedOutput: string): string | undefined {
  const match = /\bgo(\d+\.\d+(?:\.\d+)?)\b/.exec(installedOutput);
  return match === null ? undefined : `go${match[1]}`;
}

function normalizeRuntimeReference(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^runtime:/, "");
}

export function sandboxRuntimeMatchesPin(
  installedRuntime: string,
  pin: ImmutableVersionPin,
): boolean {
  const installed = normalizeRuntimeReference(installedRuntime);

  if (installed === "") {
    return false;
  }

  return [pin.immutableRef, pin.displayValue].some((reference) => {
    const expected = normalizeRuntimeReference(reference);
    return (
      expected !== "" &&
      (installed === expected || installed.startsWith(`${expected}.`))
    );
  });
}
