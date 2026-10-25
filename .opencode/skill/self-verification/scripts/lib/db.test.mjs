import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, describe, it } from 'node:test'
import { databaseSettings, queryDatabase } from './db.mjs'

const saved = { ...process.env }
let dir
let dbFile

async function seed(sql) {
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(dbFile)
  db.exec(sql)
  db.close()
}

before(() => {
  dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'db-guard-'))
  dbFile = join(dir, 'app.sqlite3')
})

after(() => {
  rmSync(dir, { recursive: true, force: true })
})

beforeEach(async () => {
  for (const key of Object.keys(process.env)) {
    if (!(key in saved)) delete process.env[key]
  }
  Object.assign(process.env, saved)
  delete process.env.SELF_VERIFY_DATABASE_URL
  delete process.env.PROD_DATABASE_URL
  process.env.DB_CONNECTION = 'sqlite'
  process.env.DB_FILE = dbFile
  rmSync(dbFile, { force: true })
  await seed('CREATE TABLE evaluations (id INTEGER PRIMARY KEY); INSERT INTO evaluations DEFAULT VALUES;')
})

describe('read-only guard', () => {
  it('rejects a DML statement hidden behind a WITH prefix', async () => {
    await assert.rejects(
      queryDatabase('WITH x AS (SELECT 1) DELETE FROM evaluations'),
      /readonly|read-only/i,
    )
    const { rows } = await queryDatabase('SELECT count(*) AS n FROM evaluations')
    assert.equal(rows[0].n, 1)
  })

  it('refuses statements that do not start with a read keyword without --allow-write', async () => {
    await assert.rejects(queryDatabase('DELETE FROM evaluations'), /non-read-only/)
  })

  it('refuses multiple statements in read-only mode', async () => {
    await assert.rejects(
      queryDatabase('SELECT 1; DELETE FROM evaluations'),
      /single statement/,
    )
  })

  it('allows writes on a non-production connection with --allow-write', async () => {
    const result = await queryDatabase('DELETE FROM evaluations', { 'allow-write': true })
    assert.equal(result.rowCount, 1)
  })
})

describe('production connection', () => {
  beforeEach(() => {
    process.env.PROD_DATABASE_URL = 'postgresql://reader@prod.example.test/app'
  })

  it('selects PROD_DATABASE_URL with --prod and marks it production', () => {
    const settings = databaseSettings({ prod: true })
    assert.equal(settings.kind, 'pg')
    assert.equal(settings.connectionString, 'postgresql://reader@prod.example.test/app')
    assert.equal(settings.production, true)
  })

  it('treats --database-url pointing at PROD_DATABASE_URL as production', () => {
    const settings = databaseSettings({ 'database-url': process.env.PROD_DATABASE_URL })
    assert.equal(settings.production, true)
  })

  it('does not mark the app SQLite connection as production', () => {
    assert.equal(databaseSettings({}).production, false)
  })

  it('fails loudly when --prod has no PROD_DATABASE_URL', () => {
    delete process.env.PROD_DATABASE_URL
    assert.throws(() => databaseSettings({ prod: true }), /PROD_DATABASE_URL/)
  })

  it('refuses --allow-write before connecting', async () => {
    await assert.rejects(
      queryDatabase('DELETE FROM evaluations', { prod: true, 'allow-write': true }),
      /refused on production/,
    )
  })
})
