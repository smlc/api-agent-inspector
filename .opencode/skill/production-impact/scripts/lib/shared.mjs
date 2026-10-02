import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const SKILL_DIR = resolve(HERE, "..", "..");

let cachedRoot = null;

export function repoRoot() {
  if (cachedRoot) return cachedRoot;
  let dir = SKILL_DIR;
  for (let i = 0; i < 12; i += 1) {
    if (
      existsSync(join(dir, "pnpm-workspace.yaml")) ||
      existsSync(join(dir, ".git"))
    ) {
      cachedRoot = dir;
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  cachedRoot = resolve(SKILL_DIR, "..", "..", "..", "..");
  return cachedRoot;
}

export function fromRoot(...parts) {
  return join(repoRoot(), ...parts);
}

export function parseArgs(argv = process.argv.slice(2), booleanFlags = []) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const [rawKey, inlineValue] = token.slice(2).split("=");
      const key = rawKey;
      if (inlineValue !== undefined) {
        flags[key] = inlineValue;
      } else if (booleanFlags.includes(key)) {
        flags[key] = true;
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
        flags[key] = argv[i + 1];
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

const COLORS = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  bold: "\x1b[1m",
};

const useColor = process.stdout.isTTY;

export function paint(color, text) {
  if (!useColor) return text;
  return `${COLORS[color]}${text}${COLORS.reset}`;
}

export const log = {
  info: (msg) => console.log(msg),
  step: (msg) => console.log(`${paint("dim", "·")} ${msg}`),
  ok: (msg) => console.log(`${paint("green", "✓")} ${msg}`),
  warn: (msg) => console.log(`${paint("yellow", "!")} ${msg}`),
  fail: (msg) => console.log(`${paint("red", "✗")} ${msg}`),
  title: (msg) => console.log(`\n${paint("bold", msg)}`),
};

export function readText(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/** Line number (1-based) of the first occurrence of `needle`, or 0. */
export function lineOf(text, needle, from = 0) {
  const index = text.indexOf(needle, from);
  return index === -1 ? 0 : text.slice(0, index).split("\n").length;
}

export function git(args, { allowFail = false } = {}) {
  try {
    const stdout = execFileSync("git", args, {
      cwd: repoRoot(),
      encoding: "utf8",
    });
    return { code: 0, stdout, ok: true };
  } catch (error) {
    if (!allowFail) {
      throw new Error(
        `git ${args.join(" ")} failed: ${String(error.stderr || error.message).trim()}`,
      );
    }
    return { code: error.status ?? 1, stdout: "", ok: false };
  }
}

export function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}
