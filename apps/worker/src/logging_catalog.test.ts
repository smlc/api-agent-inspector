import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sourceRoot = dirname(fileURLToPath(import.meta.url));
const loggingDoc = resolve(sourceRoot, "../../../docs/logging.md");

function productionSources(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return productionSources(path);
    }
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

function loggedEvents(): string[] {
  const pattern =
    /Effect\.log(?:Debug|Info|Warning|Error)\(\s*"([a-z][a-z0-9_.]*)"/g;
  return productionSources(sourceRoot).flatMap((path) =>
    [...readFileSync(path, "utf8").matchAll(pattern)].map((match) => match[1]),
  );
}

function documentedEvents(): Set<string> {
  const pattern = /`([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)`/g;
  return new Set(
    [...readFileSync(loggingDoc, "utf8").matchAll(pattern)].map(
      (match) => match[1],
    ),
  );
}

describe("worker log events", () => {
  it("finds the worker's log events in production sources", () => {
    expect(loggedEvents()).toContain("run.attempt.failed");
  });

  it("are all listed in the docs/logging.md catalog", () => {
    const documented = documentedEvents();
    const undocumented = [...new Set(loggedEvents())]
      .filter((event) => !documented.has(event))
      .sort();

    expect(undocumented).toEqual([]);
  });
});
