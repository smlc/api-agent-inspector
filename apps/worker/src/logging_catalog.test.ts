import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const thisFile = fileURLToPath(import.meta.url);
const sourceRoot = dirname(thisFile);
const loggingDoc = resolve(sourceRoot, "../../../docs/logging.md");

const knownUntestedEvents = [
  "run.cleanup.failed",
  "run.lease.lost",
  "run.lease.renewal_failed",
  "run.provider_credential.rejected",
  "run.retry_dispatch.quarantined",
];

function sourceFiles(
  dir: string,
  include: (path: string) => boolean,
): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path, include);
    }
    return include(path) ? [path] : [];
  });
}

function loggedEvents(): string[] {
  const pattern =
    /Effect\.log(?:Debug|Info|Warning|Error)\(\s*"([a-z][a-z0-9_.]*)"/g;
  return sourceFiles(
    sourceRoot,
    (path) => path.endsWith(".ts") && !path.endsWith(".test.ts"),
  ).flatMap((path) =>
    [...readFileSync(path, "utf8").matchAll(pattern)].map((match) => match[1]),
  );
}

function testSource(): string {
  return sourceFiles(
    sourceRoot,
    (path) => path.endsWith(".test.ts") && path !== thisFile,
  )
    .map((path) => readFileSync(path, "utf8"))
    .join("\n");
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

describe("test coverage of worker log events", () => {
  const tests = testSource();
  const isNamedByTest = (event: string) => tests.includes(`"${event}"`);

  it("names every logged event in a test or lists it as known untested", () => {
    const unlisted = [...new Set(loggedEvents())]
      .filter(
        (event) =>
          !isNamedByTest(event) && !knownUntestedEvents.includes(event),
      )
      .sort();

    expect(unlisted).toEqual([]);
  });

  it("drops an event from the known untested list once a test names it", () => {
    expect(knownUntestedEvents.filter(isNamedByTest)).toEqual([]);
  });

  it("lists only events the worker still logs", () => {
    const logged = new Set(loggedEvents());

    expect(knownUntestedEvents.filter((event) => !logged.has(event))).toEqual(
      [],
    );
  });
});
