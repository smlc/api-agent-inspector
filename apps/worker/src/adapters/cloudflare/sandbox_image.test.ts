import { readFileSync } from "node:fs";
import { SANDBOX_IMAGE_PINS } from "@api-agent-inspector/execution";
import { describe, expect, it } from "vitest";

interface WranglerImage {
  dockerfile?: string;
  build_vars?: Record<string, string>;
}

interface WranglerContainer {
  images?: Record<string, WranglerImage>;
}

interface WranglerConfig {
  containers?: WranglerContainer[];
}

function stripJsonc(text: string): string {
  return text
    .replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (match) =>
      match.startsWith('"') ? match : "",
    )
    .replace(/,(\s*[}\]])/g, "$1");
}

const packageRoot = new URL("../../../", import.meta.url).pathname;
const wranglerConfig: WranglerConfig = JSON.parse(
  stripJsonc(String(readFileSync(`${packageRoot}wrangler.jsonc`))),
);
const dockerfile = String(readFileSync(`${packageRoot}Dockerfile`));

const workspaceImage = wranglerConfig.containers
  ?.flatMap((container) => Object.values(container.images ?? {}))
  .find((image) => image.build_vars !== undefined);

const secretLike = /secret|token|password|credential|api[_-]?key/i;
const credentialShapes = [
  /sk-[A-Za-z0-9]{10,}/,
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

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

  it("keeps every build stage on the same Debian release", () => {
    const fromStages = [...dockerfile.matchAll(/^FROM\s+(\S+)/gm)].map(
      (match) => match[1],
    );
    expect(fromStages.length).toBeGreaterThanOrEqual(2);
    for (const stage of fromStages) {
      expect(stage).toContain("bookworm");
    }
  });

  it("trusts the system CA bundle for Node so intercepted HTTPS works", () => {
    expect(dockerfile).toContain(
      "ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt",
    );
    expect(dockerfile).toContain("ca-certificates");
  });

  it("bakes no credentials into build args, env, or the image", () => {
    for (const [name, value] of Object.entries(
      workspaceImage?.build_vars ?? {},
    )) {
      expect(name).not.toMatch(secretLike);
      expect(value).not.toMatch(secretLike);
    }

    const declaredNames = [
      ...[...dockerfile.matchAll(/^ARG\s+(\w+)/gm)].map((match) => match[1]),
      ...[...dockerfile.matchAll(/^ENV\s+(\w+)/gm)].map((match) => match[1]),
    ];
    for (const name of declaredNames) {
      expect(name).not.toMatch(secretLike);
    }

    const declaredEnvValues = [
      ...dockerfile.matchAll(/^ENV\s+\w+[=\s]+(.*)$/gm),
    ].map((match) => match[1]);
    for (const value of declaredEnvValues) {
      expect(value).not.toMatch(secretLike);
    }

    for (const shape of credentialShapes) {
      expect(dockerfile).not.toMatch(shape);
    }
  });
});
