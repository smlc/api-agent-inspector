import { readFileSync } from "node:fs";
import { SANDBOX_IMAGE_PINS } from "@api-agent-inspector/execution";
import { describe, expect, it } from "vitest";

interface WranglerImage {
  dockerfile?: string;
  build_vars?: Record<string, string>;
}

interface WranglerConfig {
  containers?: Array<{ images?: Record<string, WranglerImage> }>;
}

const packageRoot = new URL("../../../", import.meta.url).pathname;
const wranglerConfig: WranglerConfig = JSON.parse(
  String(readFileSync(`${packageRoot}wrangler.jsonc`)).replace(
    /,(\s*[}\]])/g,
    "$1",
  ),
);
const dockerfile = String(readFileSync(`${packageRoot}Dockerfile`));

const workspaceImage = wranglerConfig.containers?.[0]?.images?.workspace;

const secretLike = /secret|token|password|credential|api[_-]?key/i;

describe("sandbox workspace image", () => {
  it("builds the Dockerfile template declared in wrangler", () => {
    expect(workspaceImage?.dockerfile).toBe("./Dockerfile");
  });

  it("fills every build arg from the execution image pins", () => {
    expect(workspaceImage?.build_vars).toEqual(SANDBOX_IMAGE_PINS.buildVars);
  });

  it("declares and consumes each build var in the Dockerfile", () => {
    for (const name of Object.keys(SANDBOX_IMAGE_PINS.buildVars)) {
      expect(dockerfile).toContain(`ARG ${name}`);
      expect(dockerfile).toContain(`\${${name}}`);
    }
  });

  it("derives the base image and pinned tooling from build args", () => {
    expect(dockerfile).toContain("golang:${GO_VERSION}");
    expect(dockerfile).toContain(
      `COPY --from=${SANDBOX_IMAGE_PINS.sandboxShimImage}`,
    );
    expect(dockerfile).toContain(
      "@anthropic-ai/claude-code@${CLAUDE_CODE_VERSION}",
    );
    expect(dockerfile).toContain("@openai/codex@${CODEX_VERSION}");
  });

  it("bakes no credentials into build args, env, or the image", () => {
    for (const name of Object.keys(workspaceImage?.build_vars ?? {})) {
      expect(name).not.toMatch(secretLike);
    }
    for (const value of Object.values(workspaceImage?.build_vars ?? {})) {
      expect(value).not.toMatch(secretLike);
    }

    const declaredArguments = [...dockerfile.matchAll(/^ARG\s+(\w+)/gm)].map(
      (match) => match[1],
    );
    const declaredEnvironment = [...dockerfile.matchAll(/^ENV\s+(\w+)/gm)].map(
      (match) => match[1],
    );

    for (const name of [...declaredArguments, ...declaredEnvironment]) {
      expect(name).not.toMatch(secretLike);
    }
  });
});
