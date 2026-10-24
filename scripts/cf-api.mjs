#!/usr/bin/env node
// Thin Cloudflare REST helper for read/inspect tasks the `wrangler` CLI does not surface
// (cron schedules, queue consumers, version config). Reuses the OAuth token Wrangler
// already stored, so callers stop hand-rolling that lookup.
//
//   node scripts/cf-api.mjs GET /accounts/{account}/workers/scripts
//   node scripts/cf-api.mjs GET workers/scripts/api-agent-inspector-evaluation-worker/schedules
//   node scripts/cf-api.mjs PUT /accounts/{account}/workers/scripts/<name>/schedules \
//     --data '[{"cron":"0 0 * * *"}]'
//   node scripts/cf-api.mjs whoami
//
// The token is read from the Wrangler config (or CLOUDFLARE_API_TOKEN) and is never printed.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const API = 'https://api.cloudflare.com/client/v4'

function fail(message) {
  console.error(`✗ ${message}`)
  process.exit(1)
}

function parseArgs(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--pretty' || token === '--raw' || token === '--silent') {
      flags[token.slice(2)] = true
    } else if (token.startsWith('--')) {
      const [key, inline] = token.slice(2).split('=')
      if (inline !== undefined) {
        flags[key] = inline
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

function wranglerConfigPaths() {
  const home = homedir()
  const candidates = []
  if (process.env.WRANGLER_HOME) candidates.push(join(process.env.WRANGLER_HOME, 'config', 'default.toml'))
  if (process.platform === 'darwin') {
    candidates.push(join(home, 'Library', 'Preferences', '.wrangler', 'config', 'default.toml'))
  }
  candidates.push(join(home, '.config', '.wrangler', 'config', 'default.toml'))
  candidates.push(join(home, '.wrangler', 'config', 'default.toml'))
  return candidates
}

function wranglerBin() {
  const root = join(import.meta.dirname, '..')
  const candidates = [
    join(root, 'apps', 'worker', 'node_modules', '.bin', 'wrangler'),
    join(root, 'apps', 'dispatch-worker', 'node_modules', '.bin', 'wrangler'),
    join(root, 'node_modules', '.bin', 'wrangler'),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? null
}

// `wrangler auth token` refreshes an expired OAuth token; the raw config value
// goes stale, so prefer the CLI and fall back to the file only if it is missing.
function tokenFromWranglerCli() {
  const bin = wranglerBin()
  if (!bin) return null
  try {
    const stdout = execFileSync(bin, ['auth', 'token', '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
    const parsed = JSON.parse(stdout)
    return typeof parsed?.token === 'string' && parsed.token ? parsed.token : null
  } catch {
    return null
  }
}

function tomlString(text, key) {
  const match = new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`, 'm').exec(text)
  return match ? match[1] : null
}

function resolveToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) {
    return { token: process.env.CLOUDFLARE_API_TOKEN, source: 'CLOUDFLARE_API_TOKEN' }
  }

  const fromCli = tokenFromWranglerCli()
  if (fromCli) return { token: fromCli, source: `wrangler auth token (${wranglerBin()})` }

  for (const path of wranglerConfigPaths()) {
    if (!existsSync(path)) continue
    const token = tomlString(readFileSync(path, 'utf8'), 'oauth_token')
    if (token) return { token, source: `${path} (may be expired; run wrangler login)` }
  }
  fail(
    'No Cloudflare token. Run `wrangler login`, or set CLOUDFLARE_API_TOKEN. Looked in:\n  ' +
      wranglerConfigPaths().join('\n  '),
  )
}

async function cf(token, path, method, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try {
    json = JSON.parse(text)
  } catch {
    // non-JSON error body
  }
  return { status: response.status, ok: response.ok, json, text }
}

function printResult(result, flags) {
  if (flags.raw || !result.json) {
    console.log(result.text)
    return
  }
  console.log(JSON.stringify(result.json, null, 2))
}

async function resolveAccount(token, flags) {
  if (flags.account) return flags.account
  if (process.env.CLOUDFLARE_ACCOUNT_ID) return process.env.CLOUDFLARE_ACCOUNT_ID

  const result = await cf(token, '/accounts', 'GET')
  if (!result.ok) fail(`could not list accounts (HTTP ${result.status}): ${result.text}`)
  const accounts = result.json?.result ?? []
  if (accounts.length === 1) return accounts[0].id
  if (accounts.length === 0) fail('token sees no accounts; pass --account <id>')
  const listing = accounts.map((account) => `  ${account.id}  ${account.name}`).join('\n')
  fail(`token sees multiple accounts; pass --account <id>:\n${listing}`)
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2))
  const command = positionals[0]
  if (!command || command === 'help' || flags.help) {
    console.log(
      [
        'Cloudflare REST helper',
        '',
        '  node scripts/cf-api.mjs <METHOD> <path> [--data <json>] [--account <id>] [--raw]',
        '  node scripts/cf-api.mjs whoami [--json]',
        '',
        '  <path> may contain {account}; a path without a leading "/" is prefixed with',
        '  /accounts/{account}/. Examples:',
        '    node scripts/cf-api.mjs GET workers/scripts/<worker>/schedules',
        '    node scripts/cf-api.mjs PUT /accounts/{account}/workers/scripts/<worker>/schedules --data \'[{"cron":"0 0 * * *"}]\'',
      ].join('\n'),
    )
    return
  }

  const { token, source } = resolveToken()

  if (command === 'whoami') {
    const account = await resolveAccount(token, flags)
    if (flags.json) {
      console.log(JSON.stringify({ account, tokenSource: source }, null, 2))
      return
    }
    console.log(`account: ${account}`)
    console.log(`token:   ${source}`)
    return
  }

  const method = command.toUpperCase()
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    fail(`unsupported method "${command}"`)
  }

  const rawPath = positionals[1]
  if (!rawPath) fail('missing <path>')
  const account = rawPath.includes('{account}') || !rawPath.startsWith('/') ? await resolveAccount(token, flags) : null

  let path = rawPath.replace('{account}', account ?? '')
  if (!path.startsWith('/')) path = `/accounts/${account}/${path}`

  let body
  if (flags.data !== undefined) {
    try {
      body = JSON.parse(flags.data)
    } catch (error) {
      fail(`--data is not valid JSON: ${error.message}`)
    }
  }

  const result = await cf(token, path, method, body)
  if (!flags.silent) {
    console.error(`${method} ${path} → HTTP ${result.status}`)
  }
  printResult(result, flags)
  if (!result.ok) process.exitCode = 1
}

await main()
