import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const SKILL_DIR = resolve(HERE, '..', '..')

let cachedRoot = null

export function repoRoot() {
  if (cachedRoot) return cachedRoot
  let dir = SKILL_DIR
  for (let i = 0; i < 12; i += 1) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml')) || existsSync(join(dir, '.git'))) {
      cachedRoot = dir
      return cachedRoot
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  cachedRoot = resolve(SKILL_DIR, '..', '..', '..', '..')
  return cachedRoot
}

export function fromRoot(...parts) {
  return join(repoRoot(), ...parts)
}

export const FEATURE_MAP_PATH = join(SKILL_DIR, 'feature-map.json')
export const FEATURE_MAP_MD_PATH = join(SKILL_DIR, 'FEATURE-MAP.md')
export const FEATURE_PAGES_DIR = join(SKILL_DIR, 'features')

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

export function loadFeatureMap(path = FEATURE_MAP_PATH) {
  return readJson(path)
}

export function parseArgs(argv = process.argv.slice(2), booleanFlags = []) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const [rawKey, inlineValue] = token.slice(2).split('=')
      const key = rawKey
      if (inlineValue !== undefined) {
        flags[key] = inlineValue
      } else if (booleanFlags.includes(key)) {
        flags[key] = true
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
        flags[key] = argv[i + 1]
        i += 1
      } else {
        flags[key] = true
      }
    } else {
      positionals.push(token)
    }
  }
  return { positionals, flags }
}

const COLORS = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  bold: '\x1b[1m',
}

const useColor = process.stdout.isTTY

export function paint(color, text) {
  if (!useColor) return text
  return `${COLORS[color]}${text}${COLORS.reset}`
}

export const log = {
  info: (msg) => console.log(msg),
  step: (msg) => console.log(`${paint('dim', '·')} ${msg}`),
  ok: (msg) => console.log(`${paint('green', '✓')} ${msg}`),
  warn: (msg) => console.log(`${paint('yellow', '!')} ${msg}`),
  fail: (msg) => console.log(`${paint('red', '✗')} ${msg}`),
  title: (msg) => console.log(`\n${paint('bold', msg)}`),
}

export function expandPath(p) {
  if (!p) return p
  return p.startsWith('/') ? p : fromRoot(p)
}

export function resolveBaseUrl(map, flags = {}) {
  if (flags['base-url']) return flags['base-url'].replace(/\/$/, '')
  const envName = map.app.baseUrl.env
  if (process.env[envName]) return process.env[envName].replace(/\/$/, '')
  const pinned = readPinnedBaseUrl(map, flags)
  if (pinned) return pinned
  return map.app.baseUrl.default.replace(/\/$/, '')
}

export function baseUrlPath(map, flags = {}) {
  return join(evidenceDir(map, flags), 'base-url')
}

export function readPinnedBaseUrl(map, flags = {}) {
  const path = baseUrlPath(map, flags)
  if (!existsSync(path)) return null
  const value = readFileSync(path, 'utf8').trim()
  return value ? value.replace(/\/$/, '') : null
}

export function evidenceDir(map, flags = {}) {
  const dir = expandPath(flags['evidence-dir'] ?? map.app.evidenceDir)
  mkdirSync(dir, { recursive: true })
  return dir
}

export function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

export function unique() {
  return `${timestamp()}-${Math.random().toString(36).slice(2, 8)}`
}

const TOKEN_RE = /\{\{([^}]+)\}\}/g

export function substituteTokens(value, ctx = {}) {
  if (typeof value !== 'string') return value
  return value.replace(TOKEN_RE, (match, token) => {
    const key = token.trim()
    if (key === 'unique') return ctx.unique ?? unique()
    if (key === 'timestamp') return ctx.timestamp ?? timestamp()
    if (key === 'runId') return ctx.runId ?? ''
    if (key === 'baseUrl') return ctx.baseUrl ?? ''
    if (key.startsWith('env:')) {
      const name = key.slice(4)
      const found = process.env[name]
      return found === undefined ? '' : found
    }
    if (key.startsWith('inertia:')) {
      const path = key.slice('inertia:'.length).trim()
      const value = path
        .split('.')
        .reduce((acc, part) => (acc == null ? acc : acc[part]), ctx.inertia)
      return value === undefined || value === null ? '' : String(value)
    }
    return match
  })
}

export function chromeExecutableOverride(flags = {}) {
  if (flags['browser-executable']) return flags['browser-executable']
  const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (existsSync(macChrome)) return macChrome
  return undefined
}

function compareVersionsDesc(a, b) {
  const pa = a.split('@')[1]?.split('.').map(Number) ?? []
  const pb = b.split('@')[1]?.split('.').map(Number) ?? []
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

let playwrightModule = null

export async function loadPlaywright() {
  if (playwrightModule) return playwrightModule

  try {
    playwrightModule = await import('playwright')
    return playwrightModule
  } catch {
    // fall through to filesystem resolution
  }

  const roots = [repoRoot(), fromRoot('apps', 'api'), fromRoot('.opencode')]
  const names = ['playwright', 'playwright-core']
  const candidates = []

  for (const root of roots) {
    const pnpmDir = join(root, 'node_modules', '.pnpm')
    if (existsSync(pnpmDir)) {
      const entries = readdirSync(pnpmDir)
      for (const name of names) {
        const versions = entries.filter((entry) => entry.startsWith(`${name}@`)).sort(compareVersionsDesc)
        for (const version of versions) {
          for (const file of ['index.mjs', 'index.js']) {
            const candidate = join(pnpmDir, version, 'node_modules', name, file)
            if (existsSync(candidate)) candidates.push(candidate)
          }
        }
      }
    }
    for (const name of names) {
      for (const file of ['index.mjs', 'index.js']) {
        const candidate = join(root, 'node_modules', name, file)
        if (existsSync(candidate)) candidates.push(candidate)
      }
    }
  }

  for (const candidate of candidates) {
    try {
      const mod = await import(pathToFileURL(candidate).href)
      if (mod.chromium) {
        playwrightModule = mod
        return mod
      }
    } catch {
      // try next candidate
    }
  }

  throw new Error(
    'Could not load Playwright. Install it (e.g. `pnpm add -D playwright` in apps/api) or pass --browser-executable to reuse the system Chrome.'
  )
}

export async function launchBrowser(flags = {}) {
  const { chromium } = await loadPlaywright()
  const executablePath = chromeExecutableOverride(flags)
  return chromium.launch({
    headless: !flags.headed,
    slowMo: flags.slowmo ? Number(flags.slowmo) : undefined,
    executablePath,
  })
}

export function resolveStorageState(map, flags = {}) {
  const explicit = flags['storage-state']
  if (explicit) return expandPath(explicit)
  return expandPath(map.app.auth.storageState)
}

export function isIgnorableConsoleError(message) {
  const text = String(message)
  return (
    /favicon\.ico/i.test(text) ||
    /\[vite\]/i.test(text) ||
    /WebSocket connection to .* failed/i.test(text) ||
    /WebSocket closed without opened/i.test(text) ||
    /Failed to load resource: the server responded with a status of 404/i.test(text)
  )
}
