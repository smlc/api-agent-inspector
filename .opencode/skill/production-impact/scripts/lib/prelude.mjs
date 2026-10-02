import { readdirSync } from "node:fs";
import { fromRoot, git, lineOf, readText, repoRoot } from "./shared.mjs";

export const MIGRATIONS_DIR = "apps/api/database/migrations";
export const SCHEMA_FILE = "apps/api/database/schema.ts";
export const SHARED_CONTRACT = "packages/shared/src/index.ts";
export const WRANGLER_CONFIGS = [
  "apps/worker/wrangler.jsonc",
  "apps/dispatch-worker/wrangler.jsonc",
];

/** Files whose presence in a diff means nothing can reach production. */
const NON_PROD_PATTERNS = [
  /(^|\/)(docs|graphify-out)\//,
  /\.md$/,
  /(^|\/)\.opencode\//,
  /(^|\/)AGENTS\.md$/,
  /(^|\/)DESIGN\.md$/,
  /(^|\/)\.gitignore$/,
  /(^|\/)(tests?)\//,
  /\.test\.ts$/,
  /\.spec\.ts$/,
  /(^|\/)tmp\//,
  /(^|\/)\.github\//,
];

const PRODUCTION_OWNERS = [
  {
    id: "evaluation-worker",
    path: "apps/worker/",
    resources: [
      "RUN_SANDBOXES (DO)",
      "HYPERDRIVE",
      "EVIDENCE_BUCKET (R2)",
      "api-inspector-evaluations (consumer)",
      "DISPATCH_WORKER (service)",
      "cron * * * * *",
    ],
  },
  {
    id: "dispatch-worker",
    path: "apps/dispatch-worker/",
    resources: [
      "EVALUATION_RUNS_QUEUE (producer)",
      "api-inspector-evaluations",
    ],
  },
  {
    id: "control-plane",
    path: "apps/api/",
    resources: [
      "Neon PostgreSQL",
      "/internal/dispatch",
      "api-agent-inspector-evidence (via worker)",
    ],
  },
  {
    id: "shared-contract",
    path: "packages/shared/",
    resources: [
      "queue message shape",
      "dispatch request shape",
      "status unions",
    ],
  },
  {
    id: "agents",
    path: "packages/agents/",
    resources: ["agent harness adapter"],
  },
  {
    id: "execution",
    path: "packages/execution/",
    resources: ["ExecutionEnvironment adapter"],
  },
  { id: "graders", path: "packages/graders/", resources: ["Grader adapter"] },
];

export function resolveBaseRef(flags = {}) {
  if (flags.base) return String(flags.base);
  if (flags.range) return null;
  for (const candidate of ["origin/main", "main", "origin/master", "master"]) {
    if (
      git(["rev-parse", "--verify", "--quiet", candidate], { allowFail: true })
        .ok
    )
      return candidate;
  }
  return "HEAD~1";
}

export function changedFiles(flags = {}) {
  if (flags.range) {
    const [from, to] = String(flags.range).split("...");
    return listChanged(["diff", "--name-only", `${from}...${to}`]);
  }
  if (flags.staged) return listChanged(["diff", "--name-only", "--cached"]);
  const base = resolveBaseRef(flags);
  const mergeBase = git(["merge-base", base, "HEAD"], { allowFail: true });
  const range = mergeBase.ok
    ? `${mergeBase.stdout.trim()}...HEAD`
    : `${base}...HEAD`;
  const files = listChanged(["diff", "--name-only", range]);
  if (files.length === 0) files.push(...listChanged(["diff", "--name-only"]));
  return withUntracked(files, flags);
}

/**
 * `git diff` never reports untracked files, but a brand-new migration or
 * worker file is exactly the change most likely to be unreviewed. Merge
 * them in unless the caller asked for a committed range.
 */
function withUntracked(files, flags) {
  if (flags.range) return files;
  const untracked = git(["ls-files", "--others", "--exclude-standard"], {
    allowFail: true,
  })
    .stdout.split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return [...new Set([...files, ...untracked])];
}

function listChanged(args) {
  return git(args, { allowFail: true })
    .stdout.split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function classify(files) {
  const production = [];
  const nonProduction = [];
  for (const file of files) {
    if (NON_PROD_PATTERNS.some((pattern) => pattern.test(file)))
      nonProduction.push(file);
    else production.push(file);
  }
  return { production, nonProduction };
}

export function affectedOwners(productionFiles) {
  return PRODUCTION_OWNERS.filter((owner) =>
    productionFiles.some(
      (file) => file === owner.path || file.startsWith(owner.path),
    ),
  );
}

/* ------------------------------------------------------------------ *
 * Deterministic heuristics
 *
 * Each rule returns zero or more findings. A finding is a *signal*, not
 * a verdict: `status` reflects how strongly local evidence supports the
 * risk. `confirmed` requires proof available in-repo (a schema pattern
 * that cannot round-trip, a binding that the code still reads). Anything
 * whose magnitude depends on production data stays `plausible`.
 * ------------------------------------------------------------------ */

function finding(
  rule,
  severity,
  title,
  detail,
  evidence,
  status = "plausible",
  remedy = null,
) {
  return { rule, severity, title, detail, evidence, status, remedy };
}

/**
 * Migrations name their table two ways: a `protected tableName` field, or a
 * literal argument. Resolve whichever the file actually uses.
 */
function resolveTable(text) {
  const field = text.match(/protected\s+tableName\s*=\s*['"]([a-z_]+)['"]/i);
  if (field) return field[1];
  const literal = text.match(
    /(?:alterTable|createTable|tableExists)\(\s*['"]([a-z_]+)['"]/i,
  );
  if (literal) return literal[1];
  return "an unknown table";
}

function ruleMigrationLock(risk) {
  const files = risk.files.filter(
    (file) => file.path.startsWith(MIGRATIONS_DIR) && file.status !== "D",
  );
  const findings = [];
  for (const file of files) {
    const text = readText(fromRoot(file.path));
    if (!text) continue;
    const rel = file.path.slice(MIGRATIONS_DIR.length + 1);

    if (/alterTable\s*\(/.test(text)) {
      const line = lineOf(text, "alterTable(");
      const table = resolveTable(text);
      findings.push(
        finding(
          "migration-alter-table",
          "high",
          `alterTable on ${table} (${rel})`,
          "knex-sqlite implements dropColumn/addColumn as a full table recreation. If any other table holds a foreign key into this one, the recreation breaks the referencing constraint and the round-trip is not safe on SQLite. AGENTS.md says to fold schema changes into the original createTable migration while pre-production instead of shipping alterTable migrations.",
          [{ file: file.path, line, snippet: "alterTable(" }],
          "confirmed",
          "Fold the change into the original createTable migration, or verify `node ace migration:run` + `migration:rollback` on real Postgres and SQLite before merging.",
        ),
      );
    }

    // Only meaningful when adding a column to a table that already has rows.
    // NOT NULL with no default inside createTable is correct, not a finding.
    if (/alterTable\s*\(/.test(text)) {
      const alterBody = text.slice(text.indexOf("alterTable("));
      for (const match of alterBody.matchAll(/\.notNullable\(\)/g)) {
        const after = alterBody.slice(match.index);
        if (/^[^;]*\.defaultTo\(/.test(after)) continue;
        const line = lineOf(
          text,
          ".notNullable()",
          text.indexOf("alterTable(") + match.index,
        );
        findings.push(
          finding(
            "migration-not-null-without-default",
            "high",
            `NOT NULL column added without a default (${rel})`,
            "Adding a NOT NULL column without a default to an existing table fails on a non-empty table. The worker consumes the same Neon database, so a control-plane migration failure strands queued runs.",
            [{ file: file.path, line, snippet: ".notNullable()" }],
            "confirmed",
            "Add `.defaultTo(...)`, or add the column nullable, backfill, then add the constraint.",
          ),
        );
      }
    }

    if (/schema\.raw\s*\(/.test(text)) {
      const line = lineOf(text, "schema.raw(");
      const rawStatements = [
        ...text.matchAll(/schema\.raw\(\s*[`'"]([^`'"]+)[`'"]/g),
      ].map((m) => m[1]);
      const nonIdempotent = rawStatements.filter(
        (sql) =>
          /^\s*(CREATE|DROP|ALTER)\b/i.test(sql) &&
          !/IF\s+(NOT\s+)?EXISTS/i.test(sql),
      );
      if (nonIdempotent.length > 0) {
        findings.push(
          finding(
            "migration-raw-ddl",
            "medium",
            `Non-idempotent raw DDL in ${rel}`,
            `Raw DDL is not guarded by IF [NOT] EXISTS, so a partially-applied migration cannot be re-run. Found: ${nonIdempotent.join(" | ")}`,
            [{ file: file.path, line, snippet: nonIdempotent[0] }],
            "confirmed",
            "Guard with IF NOT EXISTS / IF EXISTS, or make the migration safe to re-enter.",
          ),
        );
      }
    }

    if (/dropColumn\s*\(/.test(text)) {
      const line = lineOf(text, "dropColumn(");
      findings.push(
        finding(
          "migration-drop-column",
          "high",
          `dropColumn in ${rel}`,
          "A deployed worker version may still read the dropped column. Neon is the system of record and there is no CDC, so the control plane and the worker must be compatible across the deploy window.",
          [{ file: file.path, line, snippet: "dropColumn(" }],
          "plausible",
          "Confirm no deployed worker reads this column, then deploy in expand/contract order.",
        ),
      );
    }
  }
  return findings;
}

function ruleIndexWithoutConcurrently(risk) {
  const findings = [];
  for (const file of risk.files) {
    if (file.status === "D") continue;
    const text = readText(fromRoot(file.path));
    if (!text) continue;
    const statements = [
      ...text.matchAll(
        /CREATE\s+(UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY)([\s\S]{0,80})/gi,
      ),
    ];
    const seen = new Set();
    for (const match of statements) {
      const line = lineOf(text, match[0]);
      if (seen.has(line)) continue;
      seen.add(line);
      findings.push(
        finding(
          "index-not-concurrent",
          "medium",
          `CREATE INDEX without CONCURRENTLY (${file.path}:${line})`,
          "A plain CREATE INDEX takes a write lock on the table for the duration of the build. AdonisJS runs this migration in a transaction, where CONCURRENTLY is not permitted — so the build must land on a quiet table instead.",
          [
            {
              file: file.path,
              line,
              snippet: match[0].replace(/\s+/g, " ").trim().slice(0, 80),
            },
          ],
          "plausible",
          "Build the index outside the transactional migration, or confirm the table has no production write traffic during deploy.",
        ),
      );
    }
  }
  return findings;
}

function ruleContractDrift(risk) {
  if (!risk.touched.has(SHARED_CONTRACT)) return [];
  const findings = [];
  const consumers = [
    "apps/worker/src/evaluation_run_queue_message_parser.ts",
    "apps/dispatch-worker/src/index.ts",
    "apps/api/app/services/dispatch_evaluation_service.ts",
  ];
  const missing = consumers.filter((path) => !risk.touched.has(path));
  if (missing.length > 0) {
    findings.push(
      finding(
        "contract-consumer-drift",
        "high",
        "packages/shared contract changed without updating every consumer",
        `The shared contract is the single source of truth for the queue message and dispatch request. These consumers were not in the diff: ${missing.join(", ")}. A worker already deployed will keep parsing the old shape.`,
        missing.map((path) => ({
          file: path,
          line: 1,
          snippet: "consumer of " + SHARED_CONTRACT,
        })),
        "plausible",
        "Update every consumer in the same PR, or prove the change is additive and backwards compatible.",
      ),
    );
  }
  return findings;
}

function ruleBindingDrift(risk) {
  const findings = [];
  for (const configPath of WRANGLER_CONFIGS) {
    if (!risk.touched.has(configPath)) continue;
    const current = readText(fromRoot(configPath));
    if (!current) continue;
    const removed = risk.removedBindingNames?.[configPath] ?? [];
    for (const name of removed) {
      const stillRead = findBindingReaders(name);
      findings.push(
        finding(
          "binding-removed-still-read",
          "high",
          `Binding ${name} removed from ${configPath}`,
          stillRead.length > 0
            ? `The binding is removed from the config but still referenced in: ${stillRead.map((f) => `${f.file}:${f.line}`).join(", ")}. A deployed worker reading a removed binding fails at runtime, not at build time.`
            : `The binding is removed from ${configPath}. No remaining source reference was found, but the deployed worker version is not visible from the diff.`,
          stillRead.length > 0
            ? stillRead
            : [
                {
                  file: configPath,
                  line: lineOf(current, '"name"') || 1,
                  snippet: name,
                },
              ],
          stillRead.length > 0 ? "confirmed" : "plausible",
          "Deploy the worker that stops reading the binding before, or in the same window as, its removal.",
        ),
      );
    }
  }
  return findings;
}

function ruleEnvKeyDrift(risk) {
  const findings = [];
  const declared = collectEnvDeclarations();
  const readFiles = risk.files.filter(
    (file) =>
      file.status !== "D" &&
      /\.(ts|jsonc)$/.test(file.path) &&
      !NON_PROD_PATTERNS.some((p) => p.test(file.path)),
  );
  const newlyRead = new Set();
  for (const file of readFiles) {
    const text = readText(fromRoot(file.path));
    if (!text) continue;
    for (const match of text.matchAll(
      /env\.get\(\s*['"]([A-Z0-9_]+)['"]\s*\)/g,
    ))
      newlyRead.add(match[1]);
    for (const match of text.matchAll(/process\.env\.([A-Z0-9_]{3,})/g))
      newlyRead.add(match[1]);
  }
  for (const key of newlyRead) {
    if (
      key.startsWith("NODE_") ||
      key === "PORT" ||
      key === "HOST" ||
      key === "TZ"
    )
      continue;
    if (
      !declared.turbo.includes(key) &&
      !declared.apiEnvExample.includes(key)
    ) {
      findings.push(
        finding(
          "env-key-not-wired",
          "medium",
          `${key} is read but not declared`,
          `Read in the diff but absent from turbo.json passThroughEnv and apps/api/.env.example. The key will resolve to undefined in local dev and in the container, which fails silently rather than loudly.`,
          [
            {
              file: "turbo.json",
              line: 1,
              snippet: `passThroughEnv missing ${key}`,
            },
          ],
          "plausible",
          `Add ${key} to turbo.json passThroughEnv and to .env.example (and .dev.vars.example for the workers).`,
        ),
      );
    }
    if (
      !declared.workerDevVars.includes(key) &&
      declared.workerSecretLike(key)
    ) {
      findings.push(
        finding(
          "worker-secret-not-declared",
          "medium",
          `${key} is a service secret with no worker binding`,
          "Workers read secrets from bindings, not process.env. Nothing in apps/worker/wrangler.jsonc or .dev.vars.example declares this key, so the worker will read undefined.",
          [{ file: "apps/worker/.dev.vars.example", line: 1, snippet: key }],
          "plausible",
          "Declare the secret in the worker config and .dev.vars.example.",
        ),
      );
    }
  }
  return findings;
}

function ruleHandEditedSchema(risk) {
  if (!risk.touched.has(SCHEMA_FILE)) return [];
  const migrationTouched = risk.files.some(
    (file) => file.path.startsWith(MIGRATIONS_DIR) && file.status !== "D",
  );
  if (migrationTouched) return [];
  return [
    finding(
      "schema-generated-file-edited",
      "medium",
      "database/schema.ts changed without a migration change",
      "schema.ts is AUTO-GENERATED by `node ace schema:generate` after `node ace migration:run`. An edit with no migration behind it describes a schema that does not exist in Neon.",
      [{ file: SCHEMA_FILE, line: 1, snippet: "auto-generated" }],
      "plausible",
      "Add the migration, run it, and let the generator rewrite schema.ts.",
    ),
  ];
}

function ruleDispatchOrdering(risk) {
  const findings = [];
  const touchesDispatch = risk.files.some(
    (file) =>
      file.path === "apps/api/app/services/dispatch_evaluation_service.ts" ||
      file.path === "apps/api/app/services/submit_evaluation_service.ts",
  );
  if (!touchesDispatch) return findings;
  const controllerTouched = risk.files.some(
    (file) =>
      file.path === "apps/api/app/controllers/evaluations_controller.ts",
  );
  if (!controllerTouched) {
    findings.push(
      finding(
        "dispatch-path-changed-alone",
        "low",
        "Dispatch contract changed in the service but not the controller",
        "The documented dispatch flow is commit -> POST /internal/dispatch -> sendBatch -> 202, and it is explicitly non-atomic. A service-only change to the dispatch shape can leave committed-but-undispatched queued runs with no automated recovery path.",
        [
          {
            file: "apps/api/app/services/dispatch_evaluation_service.ts",
            line: 1,
            snippet: "dispatch path",
          },
        ],
        "plausible",
        "Confirm the 502 path still surfaces the dispatch error and that idempotent client retry is the recovery mechanism.",
      ),
    );
  }
  return findings;
}

function ruleFenceIntegrity(risk) {
  const leaseFiles = [
    "apps/worker/src/evaluation_run_repository.ts",
    "apps/worker/src/adapters/neon/postgres_evaluation_run_repository.ts",
    "apps/worker/src/evaluation_run_consumer.ts",
    "apps/worker/src/main.ts",
  ];
  const touched = leaseFiles.filter((file) => risk.touched.has(file));
  if (touched.length === 0) return [];
  const hasLeaseTest = [...risk.testFiles].some(
    (file) => file.includes("worker") || file.includes("packages"),
  );
  if (hasLeaseTest) return [];
  return [
    finding(
      "lease-change-without-test",
      "medium",
      "Lease/claim/fencing code changed with no test in the diff",
      `Touched: ${touched.join(", ")}. These paths carry the fencing_token CAS, the SKIP LOCKED recovery sweep, and the dispatch lease. A regression here duplicates or strands runs rather than failing loudly.`,
      touched.map((file) => ({
        file,
        line: 1,
        snippet: "lease/claim surface",
      })),
      "plausible",
      "Run `pnpm --filter @api-agent-inspector/worker test` and include the diff of the lease assertions as evidence.",
    ),
  ];
}

/**
 * A migration that branches on the driver produces a *different schema* in
 * local dev than in production. Local sqlite is the default DB_CONNECTION,
 * so the divergence is invisible until the worker queries a column that
 * never got created locally.
 */
function ruleEnvDivergentMigration(risk) {
  const findings = [];
  for (const file of risk.files.filter(
    (f) => f.path.startsWith(MIGRATIONS_DIR) && f.status !== "D",
  )) {
    const text = readText(fromRoot(file.path));
    if (!text) continue;
    if (
      !/config\.client\s*!==\s*['"]pg['"]|config\.client\s*===|client\s*!==\s*['"]pg['"]/.test(
        text,
      )
    )
      continue;
    const rel = file.path.slice(MIGRATIONS_DIR.length + 1);
    const line = lineOf(text, "config.client");
    const snippet = (text.split("\n")[line - 1] ?? "").trim();
    findings.push(
      finding(
        "migration-env-divergent",
        "high",
        `${rel} applies a different schema per driver`,
        "This migration returns early unless the driver is pg, so the local sqlite database never receives the same columns as Neon. `DB_CONNECTION=sqlite` is the default in .env.example, so local migrations and tests pass against a schema that does not exist in production.",
        [{ file: file.path, line, snippet }],
        "confirmed",
        "Exercise this migration against real Postgres so the schema under test is the schema being deployed.",
      ),
    );
  }
  return findings;
}

const RULES = [
  ruleMigrationLock,
  ruleEnvDivergentMigration,
  ruleIndexWithoutConcurrently,
  ruleContractDrift,
  ruleBindingDrift,
  ruleEnvKeyDrift,
  ruleHandEditedSchema,
  ruleDispatchOrdering,
  ruleFenceIntegrity,
];

/**
 * Run every rule over an explicit set of repo-relative paths.
 *
 * Pure with respect to the diff: it only reads the files it is given, so the
 * self-test can point it at a fixture and assert on what fires. Returns every
 * finding whose evidence points at one of those paths.
 */
export function runRules(paths) {
  const list = [...paths].map((path) => ({ path, status: "M" }));
  const risk = {
    files: list,
    touched: new Set(paths),
    // Tests never reach production themselves, but whether a test changed is
    // exactly the question several rules ask, so keep them addressable.
    testFiles: new Set(
      [...paths].filter((path) => /\.(test|spec)\.ts$/.test(path)),
    ),
    removedBindingNames: {},
  };
  const findings = RULES.flatMap((rule) => rule(risk));
  return findings.filter((finding) =>
    finding.evidence.some((e) => paths.has(e.file)),
  );
}

export function buildRisk(flags = {}) {
  const paths = changedFiles(flags);
  const { production, nonProduction } = classify(paths);
  const risk = {
    files: production.map((path) => ({ path, status: "M" })),
    touched: new Set(production),
    // Tests never reach production themselves, but whether a test changed is
    // exactly the question several rules ask, so keep them addressable.
    testFiles: new Set(paths.filter((path) => /\.(test|spec)\.ts$/.test(path))),
    removedBindingNames: detectRemovedBindings(flags),
  };
  const findings = RULES.flatMap((rule) => rule(risk));
  return { risk, findings, production, nonProduction };
}

/**
 * Names present in the base wrangler config but not in the working copy.
 * Base-relative so it works for a branch diff and for uncommitted edits.
 */
function detectRemovedBindings(flags = {}) {
  const removed = {};
  for (const configPath of WRANGLER_CONFIGS) {
    const current = readText(fromRoot(configPath));
    if (!current) continue;
    let base;
    if (flags.range) {
      const [from, to] = String(flags.range).split("...");
      base = git(["show", `${from}:${configPath}`], { allowFail: true }).stdout;
    } else if (flags.staged) {
      base = git(["show", `:${configPath}`], { allowFail: true }).stdout;
    } else {
      const baseRef = resolveBaseRef(flags);
      base = git(["show", `${baseRef}:${configPath}`], {
        allowFail: true,
      }).stdout;
    }
    if (!base) continue;
    const before = extractBindingNames(base);
    const after = extractBindingNames(current);
    const diff = [...before].filter((name) => !after.has(name));
    if (diff.length > 0) removed[configPath] = diff;
  }
  return removed;
}

function extractBindingNames(text) {
  const names = new Set();
  const patterns = [
    /"binding"\s*:\s*"([A-Z0-9_]+)"/g,
    /"name"\s*:\s*"([A-Z0-9_]+)"/g,
    /"vars"\s*:\s*\{([^}]*)\}/g,
  ];
  for (const match of text.matchAll(patterns[0])) names.add(match[1]);
  for (const match of text.matchAll(patterns[1])) names.add(match[1]);
  for (const match of text.matchAll(patterns[2])) {
    for (const key of match[1].matchAll(/"([A-Z0-9_]+)"\s*:/g))
      names.add(key[1]);
  }
  return names;
}

function findBindingReaders(name) {
  const roots = ["apps/worker/src", "apps/dispatch-worker/src"];
  const found = [];
  for (const root of roots) {
    for (const file of walk(fromRoot(root))) {
      const text = readText(file);
      if (!text) continue;
      if (!new RegExp(`\\b${name}\\b`).test(text)) continue;
      found.push({
        file: file.slice(repoRoot().length + 1),
        line: lineOf(text, name),
        snippet: name,
      });
      if (found.length >= 5) return found;
    }
  }
  return found;
}

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.name.endsWith(".ts")) yield full;
  }
}

function collectEnvDeclarations() {
  const turboText = readText(fromRoot("turbo.json")) ?? "";
  const apiEnv = readText(fromRoot("apps/api/.env.example")) ?? "";
  const workerDevVars =
    readText(fromRoot("apps/worker/.dev.vars.example")) ?? "";
  const dispatchDevVars =
    readText(fromRoot("apps/dispatch-worker/.dev.vars.example")) ?? "";
  return {
    turbo: [...turboText.matchAll(/"([A-Z0-9_]{3,})"/g)].map((m) => m[1]),
    apiEnvExample: [...apiEnv.matchAll(/^([A-Z0-9_]+)=/gm)].map((m) => m[1]),
    workerDevVars: [
      ...`${workerDevVars}\n${dispatchDevVars}`.matchAll(/^([A-Z0-9_]+)=/gm),
    ].map((m) => m[1]),
    workerSecretLike: (key) => /TOKEN|SECRET|KEY|PASSWORD|URL/.test(key),
  };
}

export function affectedResources(productionFiles) {
  return affectedOwners(productionFiles).map((owner) => ({
    owner: owner.id,
    path: owner.path,
    resources: owner.resources,
  }));
}
