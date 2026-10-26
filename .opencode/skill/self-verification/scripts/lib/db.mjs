import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isAbsolute, join, relative } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fromRoot, log, repoRoot } from './shared.mjs'

const READ_ONLY_HEAD = /^\s*(select|with|table|explain|show|values)\b/i

function parseEnvFile(path) {
  if (!existsSync(path)) return {}
  const values = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    const [, key, rawValue] = match
    values[key] = rawValue
      .trim()
      .replace(/^["'](.*)["']$/s, '$1')
      .replace(/\$\{([^}]+)\}/g, (_m, name) => process.env[name] ?? '')
  }
  return values
}

function appConnection(env) {
  return (process.env.DB_CONNECTION ?? env.DB_CONNECTION ?? '').toLowerCase()
}

function resolveConnection(flags = {}) {
  const explicit = flags['database-url'] ?? process.env.SELF_VERIFY_DATABASE_URL
  if (explicit) {
    if (appConnection(parseEnvFile(fromRoot('apps', 'api', '.env'))) === 'sqlite') {
      log.warn(
        '--database-url overrides the app connection: apps/api/.env runs DB_CONNECTION=sqlite, so this queries a different database than the app wrote to',
      )
    }
    return { kind: 'pg', connectionString: explicit, source: '--database-url' }
  }

  const fileEnv = {
    ...parseEnvFile(fromRoot('apps', 'api', '.env')),
    ...parseEnvFile(fromRoot('.env')),
    ...parseEnvFile(fromRoot('.env.local')),
  }

  if (appConnection(fileEnv) === 'sqlite') {
    const appRoot = fromRoot('apps', 'api')
    const raw = process.env.DB_FILE ?? fileEnv.DB_FILE ?? join('tmp', 'db.sqlite3')
    const filename = isAbsolute(raw) ? raw : join(appRoot, raw)
    return {
      kind: 'sqlite',
      filename,
      source: `apps/api/.env DB_CONNECTION=sqlite → ${relative(repoRoot(), filename)}`,
    }
  }

  if (process.env.DATABASE_URL) {
    return { kind: 'pg', connectionString: process.env.DATABASE_URL, source: 'DATABASE_URL' }
  }

  const host = process.env.DB_HOST ?? fileEnv.DB_HOST
  if (host) {
    const user = process.env.DB_USER ?? fileEnv.DB_USER
    const password = process.env.DB_PASSWORD ?? fileEnv.DB_PASSWORD
    const port = process.env.DB_PORT ?? fileEnv.DB_PORT
    const database = process.env.DB_DATABASE ?? fileEnv.DB_DATABASE
    const auth = user
      ? `${encodeURIComponent(user)}:${encodeURIComponent(password ?? '')}@`
      : ''
    return {
      kind: 'pg',
      connectionString: `postgresql://${auth}${host}:${port ?? 5432}/${database ?? ''}`,
      source: 'apps/api/.env DB_*',
    }
  }

  const pgUser = process.env.LOCAL_PG_USER ?? 'local'
  const pgPassword = process.env.LOCAL_PG_PASSWORD ?? 'local-only'
  const pgHost = process.env.LOCAL_PG_HOST ?? '127.0.0.1'
  const pgPort = process.env.LOCAL_PG_PORT ?? '5432'
  const pgDatabase = process.env.LOCAL_PG_DATABASE ?? 'api_agent_inspector'
  return {
    kind: 'pg',
    connectionString: `postgresql://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPassword)}@${pgHost}:${pgPort}/${pgDatabase}`,
    source: 'LOCAL_PG_* (compose.yaml)',
  }
}

export function databaseSettings(flags = {}) {
  if (flags.prod) {
    const url = process.env.PROD_DATABASE_URL
    if (!url) throw new Error('--prod needs PROD_DATABASE_URL set in the environment.')
    return { kind: 'pg', connectionString: url, source: 'PROD_DATABASE_URL (production, read-only)', production: true }
  }

  const settings = resolveConnection(flags)
  const prodUrl = process.env.PROD_DATABASE_URL
  const production = settings.kind === 'pg' && Boolean(prodUrl) && settings.connectionString === prodUrl
  return { ...settings, production }
}

let cachedPg = null

async function loadPgModule() {
  if (cachedPg) return cachedPg

  const roots = [
    fromRoot('apps', 'api'),
    fromRoot('apps', 'worker'),
    fromRoot('packages', 'shared'),
    repoRoot(),
  ]
  const candidates = roots.flatMap((root) => [join(root, 'node_modules', 'pg')])

  const pnpmDir = join(repoRoot(), 'node_modules', '.pnpm')
  if (existsSync(pnpmDir)) {
    const { readdirSync } = await import('node:fs')
    const entries = readdirSync(pnpmDir)
      .filter((entry) => entry.startsWith('pg@'))
      .sort()
      .reverse()
    for (const entry of entries) {
      candidates.push(join(pnpmDir, entry, 'node_modules', 'pg'))
    }
  }

  const errors = []
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue
    try {
      const require = createRequire(pathToFileURL(join(candidate, 'index.js')).href)
      cachedPg = require(candidate)
      return cachedPg
    } catch (error) {
      errors.push(`${candidate}: ${error.message}`)
    }
  }

  throw new Error(
    `Could not load the "pg" module to query the database. Install it in apps/api (pnpm --filter api add pg) or pass --database-url. Tried:\n  ${errors.join('\n  ')}`,
  )
}

// Read-only is enforced by the database connection, not by inspecting the SQL:
// a leading-keyword check is bypassed by `WITH x AS (...) DELETE ...`.
export async function queryDatabase(sql, flags = {}) {
  if (!sql || !String(sql).trim()) throw new Error('Empty SQL statement')
  const text = String(sql).trim().replace(/;+\s*$/, '')
  const settings = databaseSettings(flags)
  if (settings.production && flags['allow-write']) {
    throw new Error('--allow-write is refused on production: the production connection is read-only.')
  }

  const returnsRows = READ_ONLY_HEAD.test(text)
  if (!flags['allow-write'] && !returnsRows) {
    throw new Error(
      `Refusing to run a non-read-only statement. Start it with SELECT/WITH/EXPLAIN/SHOW, or pass --allow-write.`,
    )
  }

  const readOnly = settings.production || !flags['allow-write']
  if (readOnly && text.includes(';')) {
    throw new Error('Read-only queries must be a single statement; remove the ";" inside the query.')
  }

  if (settings.kind === 'sqlite') return querySqlite(text, settings, { readOnly, returnsRows })
  return queryPostgres(text, settings, { readOnly })
}

// Flow SQL is written for Postgres (e.g. `count(*)::int`). SQLite has no `::`
// operator, so drop the cast suffix; SQLite is dynamically typed, so the value
// is unchanged. Keeps one flow's assertions valid on both connections.
function stripPostgresCasts(sql) {
  return sql.replace(/::\s*[A-Za-z_][A-Za-z0-9_]*(?:\s*\([^)]*\))?/g, '')
}

async function querySqlite(text, settings, { readOnly, returnsRows }) {
  if (!existsSync(settings.filename)) {
    throw new Error(
      `SQLite database not found at ${settings.filename}. apps/api/.env runs DB_CONNECTION=sqlite, so the app writes there — start the app (or run migrations) first, or pass --database-url to query another database.`,
    )
  }

  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(settings.filename, { readOnly })
  try {
    const statement = db.prepare(stripPostgresCasts(text))
    if (!returnsRows) {
      const info = statement.run()
      return { source: settings.source, rowCount: Number(info.changes ?? 0), rows: [], fields: [] }
    }
    const rows = statement.all()
    const fields = rows.length
      ? Object.keys(rows[0])
      : typeof statement.columns === 'function'
        ? statement.columns().map((column) => column.name)
        : []
    return { source: settings.source, rowCount: rows.length, rows, fields }
  } finally {
    db.close()
  }
}

async function queryPostgres(text, settings, { readOnly }) {
  const pg = await loadPgModule()
  const client = new pg.Client({
    connectionString: settings.connectionString,
    connectionTimeoutMillis: 5000,
  })
  await client.connect()
  try {
    let result
    if (readOnly) {
      await client.query('BEGIN READ ONLY')
      try {
        result = await client.query(text)
      } finally {
        await client.query('ROLLBACK')
      }
    } else {
      result = await client.query(text)
    }
    return {
      source: settings.source,
      rowCount: result.rowCount ?? result.rows.length,
      rows: result.rows,
      fields: result.fields?.map((field) => field.name) ?? [],
    }
  } finally {
    await client.end().catch(() => {})
  }
}

function renderTable(rows, fields, rowCount = rows.length) {
  if (!rows.length) {
    return rowCount ? `(${rowCount} row(s) affected)` : '(0 rows)'
  }
  const columns = fields.length ? fields : Object.keys(rows[0])
  const widths = columns.map((column) =>
    Math.max(column.length, ...rows.map((row) => formatCell(row[column]).length)),
  )
  const line = (cells) => cells.map((cell, i) => cell.padEnd(widths[i])).join('  ')
  const divider = widths.map((width) => '-'.repeat(width)).join('  ')
  return [
    line(columns),
    divider,
    ...rows.map((row) => line(columns.map((column) => formatCell(row[column])))),
    `(${rows.length} ${rows.length === 1 ? 'row' : 'rows'})`,
  ].join('\n')
}

function formatCell(value) {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'object') return JSON.stringify(value)
  const text = String(value)
  return text.length > 80 ? `${text.slice(0, 77)}...` : text
}

export async function commandDb(sql, flags = {}) {
  const result = await queryDatabase(sql, flags)
  if (flags.json) {
    console.log(JSON.stringify(result, null, 2))
    return result
  }
  log.title(result.source)
  console.log(renderTable(result.rows, result.fields, result.rowCount))
  return result
}

export function summarizeQueryResult(result) {
  const rows = result.rows.map((row) => {
    const out = {}
    for (const [key, value] of Object.entries(row)) out[key] = value instanceof Date ? value.toISOString() : value
    return out
  })
  return { rowCount: result.rowCount, rows }
}