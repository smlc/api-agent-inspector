import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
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

export function databaseSettings(flags = {}) {
  const explicit = flags['database-url'] ?? process.env.SELF_VERIFY_DATABASE_URL
  if (explicit) return { connectionString: explicit, source: '--database-url' }

  if (process.env.DATABASE_URL) {
    return { connectionString: process.env.DATABASE_URL, source: 'DATABASE_URL' }
  }

  const fileEnv = {
    ...parseEnvFile(fromRoot('apps', 'api', '.env')),
    ...parseEnvFile(fromRoot('.env')),
    ...parseEnvFile(fromRoot('.env.local')),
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
    connectionString: `postgresql://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPassword)}@${pgHost}:${pgPort}/${pgDatabase}`,
    source: 'LOCAL_PG_* (compose.yaml)',
  }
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

export async function queryDatabase(sql, flags = {}) {
  if (!sql || !String(sql).trim()) throw new Error('Empty SQL statement')
  const text = String(sql).trim().replace(/;+\s*$/, '')
  if (!flags['allow-write'] && !READ_ONLY_HEAD.test(text)) {
    throw new Error(
      `Refusing to run a non-read-only statement. Start it with SELECT/WITH/EXPLAIN/SHOW, or pass --allow-write.`,
    )
  }

  const settings = databaseSettings(flags)
  const pg = await loadPgModule()
  const client = new pg.Client({
    connectionString: settings.connectionString,
    connectionTimeoutMillis: 5000,
  })
  await client.connect()
  try {
    const result = await client.query(text)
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