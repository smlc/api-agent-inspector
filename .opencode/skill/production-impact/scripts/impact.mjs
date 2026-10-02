#!/usr/bin/env node
/**
 * Production-impact prelude.
 *
 * Deterministic only: classifies the diff, resolves affected production
 * resources from the committed graph + wrangler configs, and runs the
 * heuristic rules. No model calls. The model turn happens afterwards and
 * consumes this output.
 *
 *   node .opencode/skill/production-impact/scripts/impact.mjs check
 *   node .opencode/skill/production-impact/scripts/impact.mjs check --base origin/main
 *   node .opencode/skill/production-impact/scripts/impact.mjs check --range main...HEAD
 *   node .opencode/skill/production-impact/scripts/impact.mjs check --staged
 *   node .opencode/skill/production-impact/scripts/impact.mjs resources
 *   node .opencode/skill/production-impact/scripts/impact.mjs verdict trajectories.json
 */
import { existsSync, readFileSync } from "node:fs";
import {
  affectedResources,
  buildRisk,
  changedFiles,
  resolveBaseRef,
  WRANGLER_CONFIGS,
} from "./lib/prelude.mjs";
import { fromRoot, log, paint, parseArgs } from "./lib/shared.mjs";

const BOOLEAN_FLAGS = ["staged", "json", "quiet", "strict"];

function printFinding(finding) {
  const mark =
    finding.severity === "high"
      ? log.fail
      : finding.severity === "medium"
        ? log.warn
        : log.step;
  const status =
    finding.status === "confirmed"
      ? paint("red", "confirmed")
      : paint("yellow", "plausible");
  mark(`[${finding.rule}] ${finding.title} ${status}`);
  log.info(`    ${finding.detail}`);
  for (const evidence of finding.evidence) {
    log.info(
      `    ${paint("dim", `↳ ${evidence.file}:${evidence.line}`)} ${paint("dim", evidence.snippet.slice(0, 90))}`,
    );
  }
  if (finding.remedy) log.info(`    fix: ${finding.remedy}`);
}

function commandCheck(flags) {
  const started = Date.now();
  const { findings, production, nonProduction } = buildRisk(flags);
  const baseLabel =
    (flags.range ?? flags.staged)
      ? "index"
      : (flags.base ?? resolveBaseRef(flags));

  if (production.length === 0) {
    if (!flags.quiet) {
      log.title("Production impact prelude");
      log.ok(
        `No production-reachable files in the diff vs ${baseLabel} (${nonProduction.length} non-prod files).`,
      );
      log.info(
        "  Conclude the check here: nothing this change touches can reach production.",
      );
    }
    return {
      base: baseLabel,
      production,
      nonProduction,
      findings,
      affectedResources: [],
      verdict: "pass",
    };
  }

  if (!flags.quiet) {
    log.title(`Production impact prelude (vs ${baseLabel})`);
    log.info(
      `${paint("bold", String(production.length))} production-reachable files, ${nonProduction.length} not.`,
    );
  }

  const resources = affectedResources(production);
  if (!flags.quiet && resources.length > 0) {
    log.title("Affected production resources");
    for (const entry of resources) {
      log.step(`${paint("bold", entry.owner)} ${paint("dim", entry.path)}`);
      for (const resource of entry.resources) log.info(`    ${resource}`);
    }
  }

  if (!flags.quiet) {
    log.title(
      `Heuristics (${findings.length} signal${findings.length === 1 ? "" : "s"})`,
    );
    if (findings.length === 0) log.ok("No deterministic risk signals.");
    for (const finding of findings) printFinding(finding);
  }

  const confirmed = findings.filter((f) => f.status === "confirmed");
  const verdict = confirmed.length > 0 ? "fail" : "pass";
  if (!flags.quiet) {
    log.title("Prelude verdict");
    if (verdict === "fail") {
      log.fail(
        `fail — ${confirmed.length} confirmed signal(s). Any confirmed trajectory is a no-go.`,
      );
    } else {
      log.ok(
        "pass — no confirmed signal. Heuristic findings remain plausible and need a trajectory to confirm or refute.",
      );
    }
    log.info(paint("dim", `completed in ${Date.now() - started}ms`));
  }

  return {
    base: baseLabel,
    production,
    nonProduction,
    findings,
    affectedResources: resources,
    verdict,
  };
}

function commandResources() {
  const resources = affectedResources(changedFiles({ staged: true }));
  log.title("Production resources declared in this repo");
  for (const entry of resources) {
    log.step(paint("bold", entry.owner));
    for (const resource of entry.resources) log.info(`    ${resource}`);
  }
  log.title("Configs this skill reads as the resource registry");
  for (const config of WRANGLER_CONFIGS) {
    const exists = existsSync(fromRoot(config));
    log.info(`  ${exists ? "✓" : "✗"} ${config}`);
  }
  const graph = fromRoot("graphify-out/graph.json");
  log.info(
    `  ${existsSync(graph) ? "✓" : "✗"} graphify-out/graph.json ${existsSync(graph) ? "" : "(run `graphify update .`)"}`,
  );
  return resources;
}

function isCitation(entry) {
  if (!entry || typeof entry !== "object") return false;
  // Either a wrapper (`{ link, citation: {...} }`) or a bare citation
  // (`{ file, line }` / `{ command, output }`).
  if (typeof entry.citation === "object" && entry.citation !== null)
    return true;
  return Boolean(
    entry.file ||
    entry.line ||
    entry.command ||
    entry.output ||
    entry.graphEdge,
  );
}

function hasCitation(trajectory) {
  const flat = Array.isArray(trajectory.citations) ? trajectory.citations : [];
  const chain = Array.isArray(trajectory.chain) ? trajectory.chain : [];
  return [...flat, ...chain].some(isCitation);
}

function commandVerdict(flags) {
  const path = flags.input ?? "trajectories.json";
  if (!existsSync(path)) throw new Error(`No such file: ${path}`);
  const ledger = JSON.parse(readFileSync(path, "utf8"));
  const trajectories = ledger.trajectories ?? [];
  if (trajectories.length === 0) {
    log.warn(
      "Empty ledger. A verdict with no trajectories is not evidence — say so rather than reporting pass.",
    );
    return { verdict: "unknown", trajectories: 0 };
  }
  // Citations live on each link of the causal chain. Accept a top-level
  // `citations` array too, since a one-link trajectory reads better flat.
  const uncited = trajectories.filter((t) => !hasCitation(t));
  if (uncited.length > 0) {
    log.fail(
      `${uncited.length} trajectory/trajectories have no citations. Every link must point at a file:line, a test result, a config key, or a graph edge.`,
    );
  }
  const confirmed = trajectories.filter((t) => t.status === "confirmed");
  const verdict = confirmed.length > 0 ? "fail" : "pass";
  log.title("Verdict");
  log.info(
    `  ${confirmed.length} confirmed, ${trajectories.filter((t) => t.status === "plausible").length} plausible, ${trajectories.filter((t) => t.status === "refuted").length} refuted`,
  );
  if (verdict === "fail")
    log.fail("no-go — at least one confirmed trajectory.");
  else log.ok("go — no confirmed trajectory.");
  if (!ledger.telemetryNote) {
    log.warn(
      "No telemetryNote in the ledger. State plainly that magnitude was not verified against production.",
    );
  }
  return {
    verdict,
    trajectories: trajectories.length,
    confirmed: confirmed.length,
    uncited: uncited.length,
  };
}

function main() {
  const { positionals, flags } = parseArgs(
    process.argv.slice(2),
    BOOLEAN_FLAGS,
  );
  const command = positionals[0] ?? "check";
  // --json is for machine consumption; never interleave human output with it.
  const effective = flags.json ? { ...flags, quiet: true } : flags;
  let result;
  if (command === "check") {
    result = commandCheck(effective);
    if (effective.strict && result.verdict === "fail") process.exitCode = 1;
  } else if (command === "resources") {
    result = commandResources();
  } else if (command === "verdict") {
    result = commandVerdict({ ...effective, input: positionals[1] });
  } else {
    throw new Error(
      `Unknown command "${command}". Use check | resources | verdict.`,
    );
  }
  if (flags.json) console.log(JSON.stringify(result, null, 2));
}

try {
  main();
} catch (error) {
  // stderr, so a --json run never emits a human line into the JSON stream.
  console.error(`✗ ${String(error.message)}`);
  process.exitCode = 1;
}
