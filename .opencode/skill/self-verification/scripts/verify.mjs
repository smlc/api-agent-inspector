#!/usr/bin/env node
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import http from 'node:http'
import https from 'node:https'
import {
  baseUrlPath,
  evidenceDir,
  expandPath,
  isIgnorableConsoleError,
  launchBrowser,
  loadFeatureMap,
  loadPlaywright,
  log,
  parseArgs,
  paint,
  repoRoot,
  readPinnedBaseUrl,
  resolveBaseUrl,
  resolveStorageState,
  SKILL_DIR,
  substituteTokens,
  timestamp,
  unique,
} from './lib/shared.mjs'
import { commandDb, databaseSettings, queryDatabase } from './lib/db.mjs'

const BOOLEAN_FLAGS = [
  'allow-mutating',
  'allow-write',
  'dry-run',
  'headed',
  'help',
  'insecure',
  'json',
  'no-storage-state',
  'prod',
  'quiet',
  'strict-tls',
]

function resolveFeatureRef(map, id) {
  const exact = map.features.find((item) => item.id === id)
  if (exact) return { feature: exact, flowId: null }
  for (const feature of map.features) {
    if (id.startsWith(`${feature.id}.`)) {
      return { feature, flowId: id.slice(feature.id.length + 1) }
    }
  }
  return { feature: null, flowId: null }
}

function findFeatureFlow(map, featureId, flowId) {
  const feature = map.features.find((item) => item.id === featureId)
  if (!feature) return { error: `Unknown feature "${featureId}". Run \`verify.mjs flows\`.` }
  const flows = feature.flows ?? []
  if (!flows.length) return { error: `Feature "${featureId}" has no runnable flows.` }
  if (!flowId) return { feature, flow: flows[0] }
  const flow = flows.find((item) => item.id === flowId)
  if (!flow) return { error: `Unknown flow "${flowId}" on feature "${featureId}".` }
  return { feature, flow }
}

function locatorFor(page, feature, target) {
  if (target && typeof target === 'object') {
    return page.getByRole(target.role, { name: target.name, exact: false })
  }
  if (typeof target === 'string' && target.startsWith('@')) {
    const id = target.slice(1)
    const element = (feature.elements ?? []).find((item) => item.id === id)
    if (!element) throw new Error(`Unknown element "@${id}" on feature "${feature.id}"`)
    if (element.role && element.name) {
      return page.getByRole(element.role, { name: element.name, exact: false })
    }
    return page.locator(element.selector)
  }
  return page.locator(target)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function descendantPids(rootPid) {
  const found = []
  const seen = new Set()
  const stack = [rootPid]
  while (stack.length) {
    const pid = stack.pop()
    if (seen.has(pid)) continue
    seen.add(pid)
    try {
      const result = spawnSync('pgrep', ['-P', String(pid)], { encoding: 'utf8' })
      for (const child of (result.stdout || '').trim().split(/\s+/).filter(Boolean)) {
        const childPid = Number(child)
        if (Number.isFinite(childPid)) {
          found.push(childPid)
          stack.push(childPid)
        }
      }
    } catch {
      // pgrep unavailable; fall back to the recorded pid only
    }
  }
  return found
}

async function settle(page, ms = 350) {
  await page.waitForTimeout(ms)
  try {
    await page.waitForLoadState('networkidle', { timeout: 2000 })
  } catch {
    // HMR websockets can keep the page busy; a short settle is enough.
  }
}

async function readInertia(page, inertiaResponses, timeoutMs = 2500) {
  const deadline = Date.now() + timeoutMs
  const currentPath = new URL(page.url()).pathname
  for (;;) {
    const fromNetwork = [...inertiaResponses]
      .reverse()
      .find((entry) => new URL(entry.url).pathname === currentPath)
    if (fromNetwork) return fromNetwork.body
    if (Date.now() > deadline) break
    await page.waitForTimeout(150)
  }
  return page.evaluate(() => {
    const node = document.querySelector('script[data-page="app"]')
    if (!node) return null
    try {
      return JSON.parse(node.textContent ?? 'null')
    } catch {
      return null
    }
  })
}

function getPath(object, dotPath) {
  if (!object || !dotPath) return undefined
  return dotPath.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), object)
}

function formatStep(step) {
  return [
    step.do,
    step.target ? `${step.target}` : null,
    step.path ? `→ ${step.path}` : null,
    step.keys ? `keys=${step.keys}` : null,
    step.query ? `sql=${step.query}` : null,
    step.value !== undefined ? `= ${JSON.stringify(step.value)}` : null,
    step.text !== undefined ? `~ ${JSON.stringify(step.text)}` : null,
    step.state ? `state=${step.state}` : null,
  ]
    .filter(Boolean)
    .join(' ')
}

function normalizeCell(value) {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object') return JSON.stringify(value)
  if (typeof value === 'number') return value
  const text = String(value)
  // Postgres returns bigint/numeric as strings; compare numerically so a flow's
  // `::int` cast is optional and the same assertion holds on SQLite.
  return text.trim() !== '' && !Number.isNaN(Number(text)) ? Number(text) : text
}

function rowMatches(expected, row) {
  return Object.entries(expected).every(([key, value]) => {
    const actual = normalizeCell(row[key])
    const wanted = normalizeCell(value)
    return actual === wanted
  })
}

function assertRowMatches(expected, row, label) {
  for (const [key, value] of Object.entries(expected)) {
    const actual = normalizeCell(row[key])
    const wanted = normalizeCell(value)
    if (actual !== wanted) {
      throw new Error(
        `DB ${label} ${key} = ${JSON.stringify(actual)}, expected ${JSON.stringify(wanted)}`,
      )
    }
  }
}

function classifyError(error) {
  const message = String(error?.message ?? error)
  if (/strict mode violation|resolved to \d+ elements|did not match any elements/i.test(message)) return 'selector'
  if (/DB |Query returned|Column |No row matched/i.test(message)) return 'database'
  if (/Timeout .*exceeded|waitFor/i.test(message)) return 'timeout'
  if (/console/i.test(message)) return 'console_error'
  if (/net::|ECONNREFUSED|ENOTFOUND/i.test(message)) return 'environment'
  if (/expect|assert/i.test(message)) return 'assertion'
  return 'assertion'
}

async function runFlow({
  map,
  feature,
  flow,
  flags,
  storageStatePath,
  saveStorageStatePath,
  runDir,
  baseUrl,
}) {
  const startedAt = new Date()
  const runId = `${timestamp()}-${feature.id}.${flow.id}`
  const dir = join(runDir, runId)
  const shotsDir = join(dir, 'screenshots')
  mkdirSync(shotsDir, { recursive: true })

  const browser = await launchBrowser(flags)
  const contextOptions = {
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: !flags['strict-tls'],
  }
  if (storageStatePath && existsSync(storageStatePath)) {
    contextOptions.storageState = storageStatePath
  }
  const context = await browser.newContext(contextOptions)
  context.setDefaultTimeout(10000)
  const page = await context.newPage()

  const consoleErrorsRaw = []
  const consoleErrors = []
  const network = []
  const inertiaResponses = []
  const origin = new URL(baseUrl).origin
  const tokenContext = { runId, baseUrl, unique: unique() }

  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    consoleErrorsRaw.push(text)
    if (!isIgnorableConsoleError(text)) consoleErrors.push(text)
  })
  page.on('pageerror', (error) => {
    const text = String(error)
    consoleErrorsRaw.push(text)
    if (!isIgnorableConsoleError(text)) consoleErrors.push(text)
  })
  page.on('response', (response) => {
    const headers = response.headers()
    network.push({
      method: response.request().method(),
      url: response.url(),
      status: response.status(),
      resourceType: response.request().resourceType(),
      location: headers.location,
    })
    const isInertiaVisit =
      String(headers['x-inertia'] ?? '') === 'true' &&
      response.url().startsWith(origin) &&
      response.status() < 400
    if (isInertiaVisit) {
      response
        .json()
        .then((body) => inertiaResponses.push({ url: response.url(), status: response.status(), body }))
        .catch(() => {})
    }
  })
  page.on('requestfailed', (request) => {
    network.push({
      method: request.method(),
      url: request.url(),
      status: 0,
      error: request.failure()?.errorText ?? 'request failed',
    })
  })

  const steps = []
  let failureCategory = null

  async function executeStep(step, index) {
    const startedStep = Date.now()
    const record = {
      index,
      do: step.do,
      target: typeof step.target === 'string' ? step.target : undefined,
      status: 'passed',
      durationMs: 0,
      expected: null,
      observed: null,
      evidence: [],
    }
    const value = substituteTokens(step.value, tokenContext)
    const text = substituteTokens(step.text, tokenContext)

    switch (step.do) {
      case 'goto': {
        record.expected = `${baseUrl}${step.path}`
        await page.goto(`${baseUrl}${step.path}`, { waitUntil: 'domcontentloaded' })
        await settle(page)
        record.observed = page.url()
        break
      }
      case 'setViewport': {
        record.expected = `${step.width}x${step.height}`
        await page.setViewportSize({ width: step.width, height: step.height })
        record.observed = `${step.width}x${step.height}`
        break
      }
      case 'fill':
      case 'type': {
        record.expected = `fill ${step.target}`
        await locatorFor(page, feature, step.target).fill(String(value ?? ''))
        record.observed = String(value ?? '')
        break
      }
      case 'select': {
        record.expected = `select ${step.target} = ${value}`
        await locatorFor(page, feature, step.target).selectOption(String(value))
        record.observed = String(value)
        break
      }
      case 'click': {
        record.expected = `click ${step.target}${step.position ? ` at ${JSON.stringify(step.position)}` : ''}`
        const urlBefore = page.url()
        const clickOptions = step.position ? { position: step.position } : undefined
        await locatorFor(page, feature, step.target).click(clickOptions)
        await page
          .waitForFunction((previous) => window.location.href !== previous, urlBefore, { timeout: 5000 })
          .catch(() => {})
        await settle(page, 250)
        record.observed = page.url() === urlBefore ? 'clicked' : `navigated → ${page.url()}`
        break
      }
      case 'press': {
        record.expected = `press ${step.keys}`
        if (step.target) {
          await locatorFor(page, feature, step.target).press(step.keys)
        } else {
          await page.keyboard.press(step.keys)
        }
        await settle(page, 200)
        record.observed = 'pressed'
        break
      }
      case 'wait': {
        await page.waitForTimeout(step.ms ?? 500)
        record.observed = `waited ${step.ms ?? 500}ms`
        break
      }
      case 'assertVisible': {
        const locator = locatorFor(page, feature, step.target)
        await locator.first().waitFor({ state: 'visible', timeout: 8000 })
        if (step.state) {
          const className = (await locator.first().getAttribute('class')) ?? ''
          if (!className.includes(step.state)) {
            throw new Error(
              `Element ${step.target} visible but class "${className}" does not include "${step.state}"`
            )
          }
        }
        record.expected = `visible ${step.target}${step.state ? ` (state=${step.state})` : ''}`
        record.observed = 'visible'
        break
      }
      case 'assertHidden': {
        await locatorFor(page, feature, step.target).first().waitFor({ state: 'hidden', timeout: 8000 })
        record.expected = `hidden ${step.target}`
        record.observed = 'hidden'
        break
      }
      case 'assertText': {
        record.expected = `text contains ${JSON.stringify(text)}`
        if (step.target) {
          const body = (await locatorFor(page, feature, step.target).first().textContent()) ?? ''
          if (!body.includes(text)) throw new Error(`Text ${JSON.stringify(text)} not found in ${step.target}`)
          record.observed = body.slice(0, 200)
        } else {
          const body = await page.locator('body').innerText()
          if (!body.includes(text)) throw new Error(`Text ${JSON.stringify(text)} not found on page`)
          record.observed = 'found in body'
        }
        break
      }
      case 'assertUrl': {
        record.expected = `url contains ${step.path}`
        const url = page.url()
        if (!url.includes(step.path)) throw new Error(`URL ${url} does not contain ${step.path}`)
        record.observed = url
        break
      }
      case 'expectInertia': {
        record.expected = `inertia ${step.path}${step.equals !== undefined ? ` = ${JSON.stringify(step.equals)}` : ' defined'}`
        const payload = await readInertia(page, inertiaResponses)
        const observed = getPath(payload, step.path)
        if (step.equals !== undefined) {
          if (JSON.stringify(observed) !== JSON.stringify(step.equals)) {
            throw new Error(`Inertia ${step.path} = ${JSON.stringify(observed)}, expected ${JSON.stringify(step.equals)}`)
          }
          record.observed = observed
        } else if (observed === undefined || observed === null) {
          throw new Error(`Inertia ${step.path} is ${observed}`)
        } else {
          record.observed = observed
        }
        break
      }
      case 'expectResponse': {
        record.expected = `response ${step.urlIncludes} → ${step.status ?? 'any'}`
        const match = [...network]
          .reverse()
          .find(
            (entry) =>
              entry.url.includes(step.urlIncludes) &&
              (step.status === undefined || Number(entry.status) === Number(step.status))
          )
        if (!match) {
          throw new Error(
            `No response matching ${step.urlIncludes}${step.status ? ` with status ${step.status}` : ''}`
          )
        }
        record.observed = `${match.status} ${match.url}`
        break
      }
      case 'expectNoConsoleErrors': {
        record.expected = 'no console errors'
        if (consoleErrors.length) {
          throw new Error(`Console errors present: ${consoleErrors.join(' | ')}`)
        }
        record.observed = 'clean'
        break
      }
      case 'expectDb': {
        const rawQuery = step.query ?? step.sql
        const needsInertia =
          step.inertia !== undefined ||
          (typeof rawQuery === 'string' && rawQuery.includes('{{inertia:'))
        const payload = needsInertia ? await readInertia(page, inertiaResponses) : null
        const sql = substituteTokens(rawQuery, { ...tokenContext, inertia: payload })
        if (!sql) throw new Error('expectDb requires a "query" field')
        const result = await queryDatabase(sql, flags)
        record.db = {
          query: sql,
          rowCount: result.rowCount,
          rows: result.rows,
        }
        record.expected = [
          step.rowCount !== undefined ? `rowCount=${step.rowCount}` : null,
          step.minRows !== undefined ? `rowCount>=${step.minRows}` : null,
          step.row ? `row=${JSON.stringify(step.row)}` : null,
          step.anyRow ? `anyRow=${JSON.stringify(step.anyRow)}` : null,
          step.column ? `column=${step.column}` : null,
          step.values ? `values=${JSON.stringify(step.values)}` : null,
          step.inertia !== undefined ? `inertia=${step.inertia}` : null,
        ]
          .filter(Boolean)
          .join(' ')
        record.observed = `${result.rowCount} row(s)`
        if (step.rowCount !== undefined && result.rowCount !== step.rowCount) {
          throw new Error(`Query returned ${result.rowCount} row(s), expected ${step.rowCount}`)
        }
        if (step.minRows !== undefined && result.rowCount < step.minRows) {
          throw new Error(`Query returned ${result.rowCount} row(s), expected at least ${step.minRows}`)
        }
        if (step.row) {
          const [first] = result.rows
          if (!first) throw new Error('Query returned no rows; cannot assert first row')
          assertRowMatches(step.row, first, 'first row')
        }
        if (step.anyRow) {
          const match = result.rows.find((row) => rowMatches(step.anyRow, row))
          if (!match) {
            throw new Error(`No row matched ${JSON.stringify(step.anyRow)} in ${result.rowCount} row(s)`)
          }
          record.observed = `row ${JSON.stringify(match)}`
        }
        if (step.column) {
          if (!result.rows.length) throw new Error(`Query returned no rows; cannot read column ${step.column}`)
          const values = result.rows.map((row) => normalizeCell(row[step.column]))
          if (step.values) {
            const expected = step.values.map(normalizeCell)
            if (JSON.stringify(values) !== JSON.stringify(expected)) {
              throw new Error(
                `Column ${step.column} = ${JSON.stringify(values)}, expected ${JSON.stringify(expected)}`,
              )
            }
            record.observed = `${step.column}=${JSON.stringify(values)}`
          } else if (!result.rows.some((row) => row[step.column] !== null && row[step.column] !== undefined)) {
            throw new Error(`Column ${step.column} is NULL in every row`)
          }
        }
        if (step.inertia !== undefined) {
          if (!result.rows.length) {
            throw new Error(`Query returned no rows; cannot compare to inertia ${step.inertia}`)
          }
          const column = step.column ?? Object.keys(result.rows[0])[0]
          const observed = normalizeCell(result.rows[0][column])
          const expected = normalizeCell(getPath(payload, step.inertia))
          if (observed !== expected) {
            throw new Error(
              `DB ${column} = ${JSON.stringify(result.rows[0][column])}, but inertia ${step.inertia} = ${JSON.stringify(getPath(payload, step.inertia))}`,
            )
          }
          record.observed = `${column}=${JSON.stringify(result.rows[0][column])} == ${step.inertia}`
        }
        break
      }
      case 'screenshot': {
        const file = join(shotsDir, `${String(index).padStart(2, '0')}-${step.name ?? 'shot'}.png`)
        await page.screenshot({ path: file, fullPage: step.full !== false })
        record.expected = 'screenshot'
        record.observed = file
        record.evidence.push(file)
        break
      }
      default:
        throw new Error(`Unknown step verb "${step.do}"`)
    }

    record.durationMs = Date.now() - startedStep
    return record
  }

  let status = 'passed'
  for (const [index, step] of (flow.steps ?? []).entries()) {
    let record
    try {
      record = await executeStep(step, index)
    } catch (error) {
      record = {
        index,
        do: step.do,
        target: typeof step.target === 'string' ? step.target : undefined,
        status: 'failed',
        durationMs: 0,
        expected: step.do,
        observed: String(error?.message ?? error),
        evidence: [],
      }
      failureCategory = classifyError(error)
      status = 'failed'
      steps.push(record)
      const failureShot = join(shotsDir, 'failure-full.png')
      try {
        await page.screenshot({ path: failureShot, fullPage: true })
        record.evidence.push(failureShot)
      } catch {
        // page may already be closed
      }
      break
    }
    steps.push(record)
  }

  const failedRequests = network.filter(
    (entry) => entry.status === 0 && !/^wss?:/i.test(entry.url)
  )
  if (status === 'failed' && failedRequests.length && ['timeout', 'selector'].includes(failureCategory)) {
    failureCategory = 'environment'
  }

  const finishedAt = new Date()
  const consoleLogPath = join(dir, 'console.log')
  writeFileSync(
    consoleLogPath,
    [
      `# raw console/page errors (${consoleErrorsRaw.length})`,
      ...consoleErrorsRaw,
      '',
      `# non-ignorable console errors (${consoleErrors.length})`,
      ...consoleErrors,
      '',
    ].join('\n')
  )
  const networkPath = join(dir, 'network.json')
  writeFileSync(networkPath, JSON.stringify(network, null, 2))

  const result = {
    runId,
    featureId: feature.id,
    featureName: feature.name,
    flowId: flow.id,
    flowName: flow.name,
    mutating: Boolean(flow.mutating),
    status,
    failureCategory,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt - startedAt,
    baseUrl,
    storageState: storageStatePath && existsSync(storageStatePath) ? storageStatePath : null,
    steps,
    consoleErrors,
    consoleErrorsRaw,
    networkSummary: {
      total: network.length,
      failed: network.filter((entry) => entry.status === 0 || entry.status >= 500).length,
      notFound: network.filter((entry) => entry.status === 404).length,
    },
    lastInertia: inertiaResponses.length
      ? {
          url: inertiaResponses[inertiaResponses.length - 1].url,
          component: inertiaResponses[inertiaResponses.length - 1].body?.component,
          flash: inertiaResponses[inertiaResponses.length - 1].body?.flash ?? null,
          props: Object.keys(inertiaResponses[inertiaResponses.length - 1].body?.props ?? {}),
        }
      : null,
    artifacts: {
      dir,
      result: join(dir, 'result.json'),
      console: consoleLogPath,
      network: networkPath,
      screenshots: steps.flatMap((step) => step.evidence),
    },
  }
  if (saveStorageStatePath && status === 'passed') {
    mkdirSync(dirname(saveStorageStatePath), { recursive: true })
    writeFileSync(saveStorageStatePath, JSON.stringify(await context.storageState(), null, 2))
    result.storageStateSaved = saveStorageStatePath
  }

  writeFileSync(result.artifacts.result, JSON.stringify(result, null, 2))

  await context.close()
  await browser.close()

  return { result, dir }
}

function requireStorageState(map, flags, featureId) {
  if (flags['no-storage-state']) return null
  const isAuthFlow = featureId === 'auth.signup' || featureId === 'auth.login'
  if (isAuthFlow) return resolveStorageState(map, flags)
  const path = resolveStorageState(map, flags)
  if (!existsSync(path)) {
    throw new Error(
      `No saved auth state at ${path}. Run \`verify.mjs auth\` first, or pass --no-storage-state for public flows.`
    )
  }
  return path
}

async function ensureAuthenticated(baseUrl, storageStatePath, flags) {
  if (!storageStatePath || !existsSync(storageStatePath)) return
  const browser = await launchBrowser(flags)
  const context = await browser.newContext({
    storageState: storageStatePath,
    ignoreHTTPSErrors: !flags['strict-tls'],
  })
  const page = await context.newPage()
  try {
    await page.goto(`${baseUrl}/dashboard/overview`, { waitUntil: 'domcontentloaded' })
    await settle(page)
    if (page.url().includes('/login')) {
      throw new Error('Saved auth state is no longer valid (redirected to /login). Re-run `verify.mjs auth`.')
    }
  } finally {
    await context.close()
    await browser.close()
  }
}

function printFlowResult(result, dir) {
  const badge = result.status === 'passed' ? paint('green', 'PASS') : paint('red', 'FAIL')
  log.title(`${badge} ${result.featureId}.${result.flowId} (${result.durationMs}ms)`)
  for (const step of result.steps) {
    const marker = step.status === 'passed' ? paint('green', '✓') : paint('red', '✗')
    const detail = step.status === 'passed' ? step.observed : paint('red', step.observed)
    log.info(`  ${marker} ${step.do}${step.target ? ` ${step.target}` : ''} ${paint('dim', String(detail ?? ''))}`)
  }
  if (result.failureCategory) log.fail(`failure category: ${result.failureCategory}`)
  if (result.consoleErrors.length) {
    log.warn(`${result.consoleErrors.length} console error(s): ${result.consoleErrors[0]}`)
  }
  log.info(paint('dim', `evidence: ${dir}`))
}

function healthRequest(url, insecure) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url)
    const client = parsed.protocol === 'https:' ? https : http
    const request = client.request(
      url,
      { method: 'GET', rejectUnauthorized: parsed.hostname.endsWith('.localhost') ? false : !insecure },
      (response) => {
        let body = ''
        response.on('data', (chunk) => {
          body += chunk
        })
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            headers: response.headers,
            body,
          })
        })
      }
    )
    request.on('error', reject)
    request.setTimeout(10000, () => request.destroy(new Error('health request timed out')))
    request.end()
  })
}

async function commandHealth(map, positionals, flags) {
  const baseUrl = resolveBaseUrl(map, flags)
  const path = positionals[1] ?? '/login'
  const url = `${baseUrl}${path}`
  log.step(`GET ${url}`)
  try {
    const response = await healthRequest(url, flags.insecure)
    const type = response.headers['content-type'] ?? ''
    const hasInertia = response.body.includes('data-page="app"')
    const ok = response.status >= 200 && response.status < 400
    if (ok) log.ok(`${response.status} ${type}`)
    else log.fail(`${response.status} ${type}`)
    if (type.includes('text/html')) {
      log.info(`  inertia mount: ${hasInertia ? paint('green', 'present') : paint('yellow', 'not found')}`)
    }
    process.exitCode = ok ? 0 : 1
  } catch (error) {
    log.fail(`Unreachable: ${error.message}`)
    log.warn(`Start the app with: ${map.app.devCommand}`)
    log.warn(map.app.portlessHint)
    process.exitCode = 1
  }
}

async function commandDoctor(map, flags) {
  const baseUrl = resolveBaseUrl(map, flags)
  const envName = map.app.baseUrl.env
  const baseUrlSource = flags['base-url']
    ? '--base-url'
    : process.env[envName]
      ? `$${envName}`
      : readPinnedBaseUrl(map, flags)
        ? 'pinned by `app start --port`'
        : 'feature-map default'

  log.title('Doctor')
  log.info(`  base URL: ${baseUrl} (${baseUrlSource})`)
  log.info('')

  let hardFail = false
  let appOk = false

  try {
    const response = await healthRequest(`${baseUrl}/login`, flags.insecure)
    const type = response.headers['content-type'] ?? ''
    const hasInertia = response.body.includes('data-page="app"')
    const ok = response.status >= 200 && response.status < 400
    if (ok) {
      appOk = true
      const mount = type.includes('text/html')
        ? `, inertia mount ${hasInertia ? 'present' : paint('yellow', 'MISSING')}`
        : ''
      log.ok(`app reachable — ${response.status} ${type || 'no content-type'}${mount}`)
    } else {
      log.fail(`app returned ${response.status} for /login`)
      hardFail = true
    }
  } catch (error) {
    log.fail(`app unreachable — ${error.message}`)
    log.warn(`  start it with: ${map.app.devCommand}`)
    log.warn(`  ${map.app.portlessHint}`)
    log.warn('  if the portless URL is not serving, run: verify.mjs app start --port 3334')
    hardFail = true
  }

  try {
    await loadPlaywright()
    log.ok('playwright loadable')
  } catch (error) {
    log.fail(`playwright not loadable — ${error.message}`)
    hardFail = true
  }

  const dir = evidenceDir(map, flags)
  if (baseUrl.includes(`:${map.app.reservedPort}`)) {
    log.warn(
      `base URL is on port ${map.app.reservedPort} (the user's reserved dev server) — read-only use is fine; never bind to it or kill its process`
    )
  }
  const pidFile = join(dir, 'app.pid')
  if (existsSync(pidFile)) {
    const pidText = readFileSync(pidFile, 'utf8').trim()
    if (pidText) {
      try {
        process.kill(Number(pidText), 0)
        log.ok(`tracked app process alive (pid ${pidText})`)
      } catch {
        log.warn(`tracked pid ${pidText} is not running (stale app.pid — run \`verify.mjs app stop\`)`)
      }
    }
  }

  const statePath = resolveStorageState(map, flags)
  if (!existsSync(statePath)) {
    log.warn(
      `auth state missing at ${statePath} — run \`verify.mjs auth\` (authenticated flows need it)`
    )
  } else if (!appOk) {
    log.warn('auth state not checked — app is not reachable')
  } else {
    try {
      await ensureAuthenticated(baseUrl, statePath, flags)
      log.ok(`auth state valid (${statePath})`)
    } catch (error) {
      log.warn(`auth state invalid — ${error.message}`)
    }
  }

  const settings = databaseSettings(flags)
  try {
    await queryDatabase('SELECT 1 AS ok', flags)
    log.ok(`database reachable — ${settings.source}`)
  } catch (error) {
    log.warn(`database unreachable — ${error.message}`)
    log.info(`  connection source: ${settings.source}`)
  }

  try {
    const result = spawnSync('node', [join(SKILL_DIR, 'scripts', 'feature-map.mjs'), 'check', '--json'], {
      encoding: 'utf8',
    })
    const parsed = JSON.parse(result.stdout || '{}')
    const errors = parsed.errors ?? []
    const warnings = parsed.warnings ?? []
    if (!errors.length) {
      log.ok(`feature map in sync — ${map.routes.length} routes, ${map.features.length} features`)
    } else {
      log.warn(
        `feature map drift — ${errors.length} error(s), ${warnings.length} warning(s); run \`feature-map.mjs check\``
      )
    }
  } catch (error) {
    log.warn(`feature map check failed — ${error.message}`)
  }

  log.info('')
  if (hardFail) {
    log.fail('Not ready to drive. Resolve the failures above.')
    process.exitCode = 1
  } else {
    log.ok('Ready to drive.')
  }
}

function commandFlows(map) {
  for (const feature of map.features) {
    if (!feature.flows?.length) continue
    log.title(`${feature.name} (${feature.id})`)
    for (const flow of feature.flows) {
      const tags = [flow.mutating ? paint('yellow', 'mutating') : 'read-only']
      if (flow.requiresCredentials) tags.push('credentials')
      log.info(`  ${feature.id}.${flow.id} — ${flow.name} ${paint('dim', `[${tags.join(', ')}]`)}`)
    }
  }
}

async function commandApp(map, positionals, flags) {
  const sub = positionals[1] ?? 'status'
  const dir = evidenceDir(map, flags)
  const logFile = join(dir, 'app.log')
  const pidFile = join(dir, 'app.pid')

  if (sub === 'start') {
    const portFlag = flags.port
    const port = portFlag === undefined || portFlag === true ? null : Number(portFlag)
    if (portFlag !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
      log.fail('--port must be an integer between 1 and 65535')
      process.exitCode = 1
      return
    }
    const command = flags.command ?? (port ? map.app.plainDevCommand : map.app.devCommand)
    mkdirSync(dir, { recursive: true })
    const out = flags.quiet ? 'ignore' : openSync(logFile, 'a')
    const child = spawn('sh', ['-c', command], {
      cwd: repoRoot(),
      detached: true,
      env: port
        ? { ...process.env, PORT: String(port), HOST: '127.0.0.1', APP_URL: `http://127.0.0.1:${port}` }
        : process.env,
      stdio: ['ignore', out, out],
    })
    if (out !== 'ignore') closeSync(out)
    writeFileSync(pidFile, String(child.pid))
    if (port) writeFileSync(baseUrlPath(map, flags), `http://127.0.0.1:${port}\n`)
    else rmSync(baseUrlPath(map, flags), { force: true })
    child.unref()
    log.ok(`Started: ${command} (pid ${child.pid})`)
    if (port) {
      log.info(`base URL pinned to http://127.0.0.1:${port} — later verify.mjs commands pick it up automatically`)
    }
    log.info(`logs: ${logFile}`)
    log.info(`wait for it, then: node .opencode/skill/self-verification/scripts/verify.mjs doctor`)
    return
  }

  if (sub === 'stop') {
    rmSync(baseUrlPath(map, flags), { force: true })
    if (!existsSync(pidFile)) {
      log.warn('No app.pid found; nothing to stop')
      return
    }
    const pidText = readFileSync(pidFile, 'utf8').trim()
    if (!pidText) {
      log.warn('app.pid is empty; nothing to stop')
      return
    }
    const pid = Number(pidText)
    const targets = new Set([pid, ...descendantPids(pid)])
    try {
      process.kill(-pid, 'SIGTERM')
    } catch {
      // the process-group leader may already be gone; descendants are signalled below
    }
    for (const target of targets) {
      try {
        process.kill(target, 'SIGTERM')
      } catch {
        // already gone
      }
    }
    await sleep(1500)
    const survivors = []
    for (const target of targets) {
      try {
        process.kill(target, 0)
        survivors.push(target)
      } catch {
        // exited cleanly
      }
    }
    for (const target of survivors) {
      try {
        process.kill(target, 'SIGKILL')
      } catch {
        // already gone
      }
    }
    writeFileSync(pidFile, '')
    log.ok(
      `Stopped ${targets.size} process(es) from group ${pid}${
        survivors.length ? ` (force-killed ${survivors.length})` : ''
      }`
    )
    return
  }

  if (sub === 'status') {
    const pidText = existsSync(pidFile) ? readFileSync(pidFile, 'utf8').trim() : ''
    if (!pidText) {
      log.warn('No tracked app process. Run `verify.mjs app start` or start the dev server yourself.')
      return
    }
    try {
      process.kill(Number(pidText), 0)
      log.ok(`Tracked app process alive: pid ${pidText}`)
    } catch {
      log.warn(`Tracked pid ${pidText} is not running`)
    }
    return
  }

  if (sub === 'logs') {
    if (!existsSync(logFile)) {
      log.warn(`No log file at ${logFile}`)
      return
    }
    const lines = readFileSync(logFile, 'utf8').split('\n')
    const tail = Number(flags.tail ?? 80)
    const filtered = flags.grep ? lines.filter((line) => line.includes(flags.grep)) : lines
    console.log(filtered.slice(-tail).join('\n'))
    return
  }

  log.fail(`Unknown app subcommand "${sub}" (use start | stop | status | logs)`)
  process.exitCode = 1
}

async function commandAuth(map, flags) {
  const flowRef = flags.login ? map.app.auth.loginFlow : map.app.auth.signupFlow
  const resolved = resolveFeatureRef(map, flowRef)
  if (!resolved.feature) {
    log.fail(`Unknown auth flow "${flowRef}"`)
    process.exitCode = 1
    return
  }
  const { feature } = resolved
  const flow =
    (resolved.flowId && feature.flows.find((item) => item.id === resolved.flowId)) ??
    feature.flows[0]
  if (!flow) {
    log.fail(`Auth feature "${feature.id}" has no flows`)
    process.exitCode = 1
    return
  }
  if (flow.requiresCredentials) {
    for (const name of map.app.auth.credentialsEnv) {
      if (!process.env[name]) {
        log.fail(`Missing env ${name}`)
        process.exitCode = 1
        return
      }
    }
  }
  const baseUrl = resolveBaseUrl(map, flags)
  const dir = evidenceDir(map, flags)
  const statePath = resolveStorageState(map, flags)

  log.step(`Running ${feature.id}.${flow.id} against ${baseUrl}`)
  const { result, dir: runDir } = await runFlow({
    map,
    feature,
    flow,
    flags,
    storageStatePath: null,
    saveStorageStatePath: statePath,
    runDir: dir,
    baseUrl,
  })
  printFlowResult(result, runDir)
  if (result.status !== 'passed') {
    process.exitCode = 1
    return
  }
  log.ok(`Saved authenticated storage state: ${statePath}`)
  log.info('Authenticated flows will reuse it automatically.')
}

async function commandDbCmd(positionals, flags) {
  const file = flags.file
  const sql = flags.query ?? positionals.slice(1).join(' ')
  if (file) {
    const path = expandPath(file)
    if (!existsSync(path)) {
      log.fail(`No SQL file at ${path}`)
      process.exitCode = 1
      return
    }
    return commandDb(readFileSync(path, 'utf8'), flags)
  }
  if (!sql) {
    log.fail('Usage: verify.mjs db "SELECT ..." [--json] | --file <path.sql>')
    process.exitCode = 1
    return
  }
  try {
    await commandDb(sql, flags)
  } catch (error) {
    log.fail(`${error.message}`)
    log.info(`connection source: ${databaseSettings(flags).source}`)
    process.exitCode = 1
  }
}

async function commandShot(map, positionals, flags) {
  const path = positionals[1] ?? '/dashboard/overview'
  const baseUrl = resolveBaseUrl(map, flags)
  const dir = evidenceDir(map, flags)
  const statePath = resolveStorageState(map, flags)
  const runId = `${timestamp()}-shot`
  const runDir = join(dir, runId)
  mkdirSync(runDir, { recursive: true })

  const browser = await launchBrowser(flags)
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ignoreHTTPSErrors: !flags['strict-tls'],
    ...(existsSync(statePath) && !flags['no-storage-state'] ? { storageState: statePath } : {}),
  })
  const page = await context.newPage()
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !isIgnorableConsoleError(msg.text())) errors.push(msg.text())
  })
  page.on('pageerror', (error) => {
    if (!isIgnorableConsoleError(String(error))) errors.push(String(error))
  })

  await page.goto(`${baseUrl}${path}`, { waitUntil: 'domcontentloaded' })
  await settle(page, 800)
  const viewport = join(runDir, 'viewport.png')
  const full = join(runDir, 'full.png')
  await page.screenshot({ path: viewport })
  await page.screenshot({ path: full, fullPage: true })
  writeFileSync(join(runDir, 'console.log'), errors.join('\n'))
  await context.close()
  await browser.close()

  log.ok(`Screenshots for ${baseUrl}${path}`)
  log.info(`  ${viewport}`)
  log.info(`  ${full}`)
  if (errors.length) log.fail(`${errors.length} console error(s): ${errors[0]}`)
  else log.ok('no console errors')
  process.exitCode = errors.length ? 1 : 0
}

async function commandFeature(map, positionals, flags) {
  const featureId = positionals[1]
  if (!featureId) {
    log.fail('Usage: verify.mjs feature <featureId> [--flow <flowId>]')
    process.exitCode = 1
    return
  }
  const { feature, flow, error } = findFeatureFlow(map, featureId, flags.flow)
  if (error) {
    log.fail(error)
    process.exitCode = 1
    return
  }

  log.title(`${feature.name} — ${flow.name}`)
  for (const [index, step] of (flow.steps ?? []).entries()) {
    log.info(`  ${index + 1}. ${formatStep(step)}`)
  }

  if (flow.requiresCredentials) {
    for (const name of map.app.auth.credentialsEnv) {
      if (!process.env[name]) {
        log.fail(`Flow requires credentials; set ${name}`)
        process.exitCode = 1
        return
      }
    }
  }

  if (flow.mutating && !flags['allow-mutating'] && !flags['dry-run']) {
    log.warn('This flow mutates state. Re-run with --allow-mutating to execute it.')
    process.exitCode = 2
    return
  }

  if (flags['dry-run']) {
    log.ok('Dry run: steps listed above; nothing executed.')
    return
  }

  let storageStatePath = null
  try {
    storageStatePath = requireStorageState(map, flags, feature.id)
  } catch (error) {
    log.fail(error.message)
    process.exitCode = 1
    return
  }

  const baseUrl = resolveBaseUrl(map, flags)
  const dir = evidenceDir(map, flags)
  try {
    await ensureAuthenticated(baseUrl, storageStatePath, flags)
  } catch (error) {
    log.fail(error.message)
    process.exitCode = 1
    return
  }

  const { result, dir: runDir } = await runFlow({
    map,
    feature,
    flow,
    flags,
    storageStatePath,
    runDir: dir,
    baseUrl,
  })
  printFlowResult(result, runDir)
  process.exitCode = result.status === 'passed' ? 0 : 1
}

function printHelp() {
  console.log(`self-verification CLI

Usage:
  verify.mjs health [path] [--base-url <url>]
  verify.mjs doctor [--base-url <url>]
  verify.mjs app <start|stop|status|logs> [--command <cmd>] [--port <n>] [--tail <n>] [--grep <text>]
  verify.mjs auth [--login]
  verify.mjs shot [path] [--name <n>]
  verify.mjs db "SELECT ..." [--json]        Run a read-only query against the app's database
  verify.mjs db --file <path.sql> [--json]  Run a read-only query from a file (DB_CONNECTION: sqlite or pg)
  verify.mjs flows
  verify.mjs feature <featureId> [--flow <flowId>] [--allow-mutating] [--dry-run]

Global flags:
  --base-url <url>        Override app base URL (default: app.baseUrl or SELF_VERIFY_BASE_URL)
  --storage-state <path>  Playwright storage state for authenticated runs
  --no-storage-state      Run without auth state (public pages)
  --evidence-dir <path>   Where to write evidence bundles
  --headed                Show the browser
  --slowmo <ms>           Slow down actions
  --strict-tls            Enforce TLS verification (default: ignore)
  --json                  Print check output as JSON (feature-map.mjs)
  --database-url <url>    Query Postgres instead of the app's configured connection (db/expectDb)
  --allow-write           Permit non-SELECT statements for db/expectDb (default: read-only; refused with --prod)
  --prod                  Query PROD_DATABASE_URL, always read-only at the connection (db/expectDb)
`)
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2), BOOLEAN_FLAGS)
  const command = positionals[0]

  if (flags.help || command === 'help' || !command) {
    printHelp()
    return
  }

  const map = loadFeatureMap()

  switch (command) {
    case 'health':
      await commandHealth(map, positionals, flags)
      return
    case 'doctor':
      await commandDoctor(map, flags)
      return
    case 'app':
      await commandApp(map, positionals, flags)
      return
    case 'auth':
      await commandAuth(map, flags)
      return
    case 'shot':
      await commandShot(map, positionals, flags)
      return
    case 'flows':
      commandFlows(map)
      return
    case 'db':
      await commandDbCmd(positionals, flags)
      return
    case 'feature':
      await commandFeature(map, positionals, flags)
      return
    default:
      log.fail(`Unknown command "${command}"`)
      printHelp()
      process.exitCode = 1
  }
}

main().catch((error) => {
  log.fail(error.message)
  process.exitCode = 1
})
