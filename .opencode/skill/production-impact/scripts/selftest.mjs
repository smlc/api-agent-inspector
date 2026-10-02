#!/usr/bin/env node
/**
 * Self-test for the production-impact prelude rules.
 *
 * Each case writes a fixture migration into the repo, runs `runRules` over it,
 * and asserts on which rules fired. Fixtures are removed in a finally block, so
 * a failure never leaves a stray migration behind.
 *
 *   node .opencode/skill/production-impact/scripts/selftest.mjs
 */
import { rmSync, writeFileSync } from "node:fs";
import { runRules } from "./lib/prelude.mjs";
import { fromRoot } from "./lib/shared.mjs";

const created = [];

function probe(name, body) {
  const relative = `apps/api/database/migrations/${name}`;
  writeFileSync(
    fromRoot(relative),
    `import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  protected tableName = 'evaluation_runs'

  async up() {
${body}
  }
}
`,
  );
  created.push(relative);
  return relative;
}

const MIGRATION = (body) => `    ${body}`;

const CASES = [
  {
    name: "alterTable on an existing table is confirmed",
    file: () =>
      probe(
        "9999999999001_selftest_alter.ts",
        MIGRATION(
          "this.schema.alterTable(this.tableName, (table) => {\n      table.integer('x').nullable()\n    })",
        ),
      ),
    expect: { "migration-alter-table": "confirmed" },
  },
  {
    name: "NOT NULL without a default inside alterTable is confirmed",
    file: () =>
      probe(
        "9999999999002_selftest_notnull.ts",
        MIGRATION(
          "this.schema.alterTable(this.tableName, (table) => {\n      table.string('x').notNullable()\n    })",
        ),
      ),
    expect: { "migration-not-null-without-default": "confirmed" },
  },
  {
    name: "NOT NULL inside createTable is not a finding (table is empty)",
    file: () =>
      probe(
        "9999999999003_selftest_create.ts",
        MIGRATION(
          "this.schema.createTable(this.tableName, (table) => {\n      table.string('x').notNullable()\n    })",
        ),
      ),
    expect: { "migration-not-null-without-default": false },
  },
  {
    name: "NOT NULL with a default inside alterTable is not a finding",
    file: () =>
      probe(
        "9999999999004_selftest_default.ts",
        MIGRATION(
          "this.schema.alterTable(this.tableName, (table) => {\n      table.string('x').notNullable().defaultTo('a')\n    })",
        ),
      ),
    expect: { "migration-not-null-without-default": false },
  },
  {
    name: "driver-conditional migration is confirmed",
    file: () =>
      probe(
        "9999999999005_selftest_driver.ts",
        MIGRATION(
          "const client = (this.schema as any).client\n    if (client.config.client !== 'pg') {\n      return\n    }",
        ),
      ),
    expect: { "migration-env-divergent": "confirmed" },
  },
  {
    name: "guarded raw DDL is not flagged as non-idempotent",
    file: () =>
      probe(
        "9999999999006_selftest_guarded.ts",
        MIGRATION("this.schema.raw('CREATE INDEX IF NOT EXISTS i ON t (a)')"),
      ),
    expect: { "migration-raw-ddl": false },
  },
  {
    name: "unguarded raw DDL is flagged as non-idempotent",
    file: () =>
      probe(
        "9999999999007_selftest_raw.ts",
        MIGRATION("this.schema.raw('CREATE UNIQUE INDEX i ON t (a)')"),
      ),
    expect: { "migration-raw-ddl": "confirmed" },
  },
];

function cleanup() {
  while (created.length > 0) {
    try {
      rmSync(fromRoot(created.pop()), { force: true });
    } catch {
      /* best effort */
    }
  }
}

function runCase(testCase) {
  const problems = [];
  const file = testCase.file();
  let findings;
  try {
    findings = runRules(new Set([file]));
  } finally {
    cleanup();
  }
  for (const [rule, expected] of Object.entries(testCase.expect)) {
    const match = findings.find((f) => f.rule === rule);
    if (expected === false) {
      if (match)
        problems.push(`expected ${rule} not to fire, got ${match.status}`);
      continue;
    }
    if (!match) {
      problems.push(`expected ${rule} to fire`);
      continue;
    }
    if (match.status !== expected)
      problems.push(`expected ${rule} status=${expected}, got ${match.status}`);
  }
  return problems;
}

let failures = 0;
try {
  for (const testCase of CASES) {
    const problems = runCase(testCase);
    if (problems.length > 0) {
      failures += 1;
      console.log(`✗ ${testCase.name}`);
      for (const problem of problems) console.log(`    ${problem}`);
    } else {
      console.log(`✓ ${testCase.name}`);
    }
  }
} finally {
  cleanup();
}

if (failures > 0) {
  console.log(`\n${failures}/${CASES.length} cases failed`);
  process.exitCode = 1;
} else {
  console.log(`\nall ${CASES.length} cases passed`);
}
