#!/usr/bin/env node
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  FEATURE_MAP_MD_PATH,
  FEATURE_MAP_PATH,
  FEATURE_PAGES_DIR,
  loadFeatureMap,
  log,
  parseArgs,
  paint,
  repoRoot,
  writeJson,
} from './lib/shared.mjs'

const ROUTE_RE = /router\s*\.\s*(get|post|put|patch|delete|any|on)\(\s*['"`]([^'"`]+)['"`]/g

function parseCodeRoutes(map) {
  const routeFile = join(repoRoot(), map.sources.routes)
  if (!existsSync(routeFile)) {
    return { routes: [], error: `Routes source not found: ${map.sources.routes}` }
  }
  const text = readFileSync(routeFile, 'utf8')
  const routes = []
  for (const match of text.matchAll(ROUTE_RE)) {
    routes.push({
      method: match[1] === 'on' ? 'GET' : match[1].toUpperCase(),
      path: match[2],
    })
  }
  return { routes, error: null }
}

function normalizePath(path) {
  if (!path) return path
  return path.startsWith('/') ? path : `/${path}`
}

function checkMap(map) {
  const errors = []
  const warnings = []

  const featureIds = new Set()
  const routeIds = new Set(map.routes.map((route) => route.id))
  const routePaths = new Set(map.routes.map((route) => normalizePath(route.path)))

  if (routeIds.size !== map.routes.length) {
    errors.push('Duplicate route ids in feature-map.json')
  }

  for (const route of map.routes) {
    if (!route.intent) warnings.push(`Route "${route.id}" has no intent`)
    if (route.page && !existsSync(join(repoRoot(), route.page))) {
      errors.push(`Route "${route.id}" page does not exist: ${route.page}`)
    }
  }

  const { routes: codeRoutes, error: routeError } = parseCodeRoutes(map)
  if (routeError) errors.push(routeError)

  const codePaths = [...new Set(codeRoutes.map((route) => normalizePath(route.path)))]
  const missingInMap = codePaths.filter((path) => !routePaths.has(path))
  const staleInMap = [...routePaths].filter((path) => !codePaths.includes(path))
  for (const path of missingInMap) errors.push(`Route in code but not in map: ${path}`)
  for (const path of staleInMap) errors.push(`Route in map but not in code: ${path}`)

  for (const feature of map.features) {
    if (featureIds.has(feature.id)) errors.push(`Duplicate feature id: ${feature.id}`)
    featureIds.add(feature.id)
    if (!routeIds.has(feature.route)) {
      errors.push(`Feature "${feature.id}" references unknown route "${feature.route}"`)
    }
    if (!feature.gotchas?.length) warnings.push(`Feature "${feature.id}" has no gotchas`)
    if (!feature.userPov?.length) warnings.push(`Feature "${feature.id}" has no userPov entry points`)

    const elementIds = new Set()
    for (const element of feature.elements ?? []) {
      if (elementIds.has(element.id)) {
        errors.push(`Feature "${feature.id}" has duplicate element id "${element.id}"`)
      }
      elementIds.add(element.id)
      if (!element.selector && !(element.role && element.name)) {
        errors.push(`Element "${feature.id}.${element.id}" needs a selector or role+name`)
      }
      if (!element.marker) {
        warnings.push(`Element "${feature.id}.${element.id}" has no marker (drift check skipped)`)
        continue
      }
      if (!element.source) {
        errors.push(`Element "${feature.id}.${element.id}" has a marker but no source`)
        continue
      }
      const [file] = element.source.split(':')
      const absolute = join(repoRoot(), file)
      if (!existsSync(absolute)) {
        errors.push(`Element "${feature.id}.${element.id}" source missing: ${file}`)
        continue
      }
      const sourceText = readFileSync(absolute, 'utf8')
      if (!sourceText.includes(element.marker)) {
        errors.push(
          `Element "${feature.id}.${element.id}" marker not found in ${file}: ${JSON.stringify(element.marker)}`
        )
      }
    }

    const flowIds = new Set()
    for (const flow of feature.flows ?? []) {
      if (flowIds.has(flow.id)) {
        errors.push(`Feature "${feature.id}" has duplicate flow id "${flow.id}"`)
      }
      flowIds.add(flow.id)
      for (const [index, step] of (flow.steps ?? []).entries()) {
        if (typeof step.target === 'string' && step.target.startsWith('@')) {
          const id = step.target.slice(1)
          if (!elementIds.has(id)) {
            errors.push(
              `Flow "${feature.id}.${flow.id}" step ${index} references unknown element "@${id}"`
            )
          }
        }
      }
    }
  }

  return { errors, warnings, missingInMap, staleInMap }
}

function slugify(path) {
  return path
    .replace(/^\//, '')
    .replace(/[^a-zA-Z0-9]+/g, '.')
    .replace(/^\.|\.$/g, '')
    .toLowerCase() || 'root'
}

function syncMap(map) {
  const { routes: codeRoutes } = parseCodeRoutes(map)
  const codePaths = new Set(codeRoutes.map((route) => normalizePath(route.path)))
  const added = []
  const marked = []

  for (const route of map.routes) {
    const present = codePaths.has(normalizePath(route.path))
    if (!present) {
      if (!route.stale) marked.push(route.path)
      route.stale = true
    } else if (route.stale) {
      delete route.stale
    }
  }

  const knownPaths = new Set(map.routes.map((route) => normalizePath(route.path)))
  for (const path of codePaths) {
    if (knownPaths.has(path)) continue
    const methods = [
      ...new Set(codeRoutes.filter((route) => normalizePath(route.path) === path).map((r) => r.method)),
    ]
    map.routes.push({
      id: slugify(path),
      methods,
      path,
      page: null,
      layout: null,
      auth: null,
      intent: 'UNMAPPED — enrich this route and add its features.',
      needsEnrichment: true,
    })
    added.push(path)
  }

  map.generatedAt = new Date().toISOString()
  return { added, marked }
}

function renderMarkdown(map) {
  const lines = []
  lines.push('# Feature Map')
  lines.push('')
  lines.push(
    '> AUTO-GENERATED from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand.'
  )
  lines.push('')
  lines.push(
    `Canonical map: \`feature-map.json\` · routes: ${map.routes.length} · features: ${map.features.length}`
  )
  lines.push('')

  lines.push('## Routes')
  lines.push('')
  lines.push('| Route | Methods | Path | Page | Auth | Intent |')
  lines.push('| --- | --- | --- | --- | --- | --- |')
  for (const route of map.routes) {
    lines.push(
      `| \`${route.id}\` | ${(route.methods ?? []).join(', ')} | \`${route.path}\` | ${
        route.page ? `\`${route.page}\`` : '—'
      } | ${route.auth === true ? 'yes' : route.auth === false ? 'no' : '—'} | ${route.intent ?? ''} |`
    )
  }
  lines.push('')

  lines.push('## Features')
  lines.push('')
  for (const feature of map.features) {
    lines.push(`### ${feature.name} (\`${feature.id}\`)`)
    lines.push('')
    lines.push(`- Route: \`${feature.route}\``)
    lines.push(`- Intent: ${feature.intent}`)
    lines.push(`- Verification page: \`features/${featureSlug(feature.id)}.md\``)
    if (feature.preconditions?.length) {
      lines.push(`- Preconditions: ${feature.preconditions.join('; ')}`)
    }
    if (feature.entry?.selector) {
      lines.push(`- Entry: \`${feature.entry.selector}\``)
    }
    lines.push('')

    if (feature.elements?.length) {
      lines.push('| Element | Selector | Source | Stable | Description |')
      lines.push('| --- | --- | --- | --- | --- |')
      for (const element of feature.elements) {
        const selector = element.selector
          ? `\`${element.selector}\``
          : `role=${element.role} name=${element.name}`
        lines.push(
          `| \`${element.id}\` | ${selector} | \`${element.source}\` | ${
            element.stable === false ? 'no' : 'yes'
          } | ${element.description} |`
        )
      }
      lines.push('')
    }

    if (feature.shortcuts?.length) {
      lines.push('**Shortcuts**')
      lines.push('')
      for (const shortcut of feature.shortcuts) {
        lines.push(
          `- \`${shortcut.keys.join('+')}\` — ${shortcut.effect} (${shortcut.when}) — \`${shortcut.source}\``
        )
      }
      lines.push('')
    }

    if (feature.flows?.length) {
      lines.push('**Flows**')
      lines.push('')
      for (const flow of feature.flows) {
        const tags = [flow.mutating ? 'mutating' : 'read-only']
        if (flow.requiresCredentials) tags.push('credentials')
        lines.push(`- \`${feature.id}.${flow.id}\` — ${flow.name} (${tags.join(', ')})`)
        for (const [index, step] of (flow.steps ?? []).entries()) {
          const detail = [
            step.target ? `target=${step.target}` : null,
            step.value !== undefined ? `value=${JSON.stringify(step.value)}` : null,
            step.keys ? `keys=${step.keys}` : null,
            step.path ? `path=${step.path}` : null,
            step.text ? `text=${JSON.stringify(step.text)}` : null,
            step.state ? `state=${step.state}` : null,
            step.position ? `position=${JSON.stringify(step.position)}` : null,
          ]
            .filter(Boolean)
            .join(' ')
          lines.push(`  ${index + 1}. \`${step.do}\`${detail ? ` ${detail}` : ''}`)
        }
      }
      lines.push('')
    }
  }

  return `${lines.join('\n').trimEnd()}\n`
}

function renderToDisk(map) {
  writeFileSync(FEATURE_MAP_MD_PATH, renderMarkdown(map))
}

function featureSlug(id) {
  return id
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
}

function summarizeStep(step) {
  const parts = [step.do]
  if (step.target) parts.push(step.target)
  if (step.path) parts.push(step.path)
  if (step.keys) parts.push(step.keys)
  if (step.value !== undefined) parts.push(JSON.stringify(step.value))
  if (step.text !== undefined) parts.push(JSON.stringify(step.text))
  if (step.state) parts.push(`state=${step.state}`)
  if (step.query) parts.push('sql')
  return parts.join(' ')
}

function renderFeatureMarkdown(feature, map) {
  const lines = []
  lines.push(`# ${feature.name}`)
  lines.push('')
  lines.push(feature.description ?? feature.intent ?? '')
  lines.push('')
  lines.push(
    '> Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.'
  )
  lines.push('')
  lines.push(`- Route: \`${feature.route}\``)
  lines.push(`- Feature id: \`${feature.id}\``)
  lines.push('')

  lines.push('## Sub-features')
  lines.push('')
  const subFeatures =
    feature.subFeatures ??
    (feature.flows ?? []).map((flow) => ({ id: `${feature.id}.${flow.id}`, description: flow.name }))
  if (!subFeatures.length) lines.push('- (none recorded)')
  for (const sub of subFeatures) lines.push(`- \`${sub.id}\` ${sub.description}`)
  lines.push('')

  lines.push('## How to get to it (user POV)')
  lines.push('')
  const entryPoints = feature.userPov ?? []
  if (!entryPoints.length) lines.push('- (none recorded)')
  for (const entry of entryPoints) lines.push(`- ${entry}`)
  lines.push('')

  lines.push('## Driving it with self-verification')
  lines.push('')
  lines.push('Preconditions:')
  lines.push('')
  lines.push('- `verify.mjs doctor` reports the app reachable at the resolved base URL.')
  for (const precondition of feature.preconditions ?? []) lines.push(`- ${precondition}`)
  lines.push('')
  const flows = feature.flows ?? []
  if (!flows.length) {
    lines.push(
      '- No UI flow is mapped for this feature. Drive it directly (HTTP/CLI) and record the evidence manually.'
    )
  }
  for (const flow of flows) {
    const tags = [flow.mutating ? 'mutating' : 'read-only']
    if (flow.requiresCredentials) tags.push('credentials')
    const flag = flow.mutating ? ' --allow-mutating' : ''
    lines.push(`- **${flow.name}.** \`${feature.id}.${flow.id}\` (${tags.join(', ')}).`)
    lines.push(
      `  - Run \`node .opencode/skill/self-verification/scripts/verify.mjs feature ${feature.id} --flow ${flow.id}${flag}\`.`
    )
    const steps = (flow.steps ?? []).map((step, index) => `${index + 1}. \`${summarizeStep(step)}\``)
    if (steps.length) lines.push(`  - Steps: ${steps.join(' · ')}.`)
    lines.push(
      `  - Passes when the flow reports PASS; evidence lands in \`${map.app.evidenceDir}/<timestamp>-${feature.id}.${flow.id}/\`.`
    )
  }
  lines.push('')

  lines.push('## Gotchas')
  lines.push('')
  const gotchas = feature.gotchas ?? []
  if (!gotchas.length) lines.push('- (none recorded)')
  for (const gotcha of gotchas) lines.push(`- ${gotcha}`)
  lines.push('')

  return `${lines.join('\n').trimEnd()}\n`
}

function renderFeatureIndex(map) {
  const lines = []
  lines.push(`# ${map.app.name} verification map`)
  lines.push('')
  lines.push(
    'Generated from `feature-map.json` by `node .opencode/skill/self-verification/scripts/feature-map.mjs render`. Do not edit by hand; edit the JSON and re-render.'
  )
  lines.push('')
  lines.push(
    'Read `../SKILL.md` first for launch, doctor, driving, evidence, and cleanup. Each feature page below has four sections: Sub-features, How to get to it (user POV), Driving it with self-verification, and Gotchas.'
  )
  lines.push('')
  lines.push('## Baseline preconditions')
  lines.push('')
  lines.push(
    `- Launch with \`${map.app.devCommand}\` and confirm readiness with \`node .opencode/skill/self-verification/scripts/verify.mjs doctor\`.`
  )
  lines.push(
    `- Port ${map.app.reservedPort} is reserved for the user's dev server: never bind to it or kill its process.`
  )
  lines.push(
    '- Run `verify.mjs auth` once to save a session for authenticated flows; re-run it to reset a tenant whose data preconditions drifted.'
  )
  lines.push('')
  lines.push('## Features')
  lines.push('')
  for (const feature of map.features) {
    lines.push(
      `- [${feature.name}](./${featureSlug(feature.id)}.md) — ${feature.description ?? feature.intent}`
    )
  }
  lines.push('')
  return lines.join('\n')
}

function renderFeaturePages(map) {
  mkdirSync(FEATURE_PAGES_DIR, { recursive: true })
  const keep = new Set(['README.md'])
  for (const feature of map.features) {
    const name = `${featureSlug(feature.id)}.md`
    keep.add(name)
    writeFileSync(join(FEATURE_PAGES_DIR, name), renderFeatureMarkdown(feature, map))
  }
  writeFileSync(join(FEATURE_PAGES_DIR, 'README.md'), renderFeatureIndex(map))
  for (const entry of readdirSync(FEATURE_PAGES_DIR)) {
    if (entry.endsWith('.md') && !keep.has(entry)) {
      rmSync(join(FEATURE_PAGES_DIR, entry))
    }
  }
  return keep.size
}

function findMatches(map, query) {
  const needle = query.toLowerCase()
  const results = []
  for (const feature of map.features) {
    if (
      feature.id.toLowerCase().includes(needle) ||
      feature.name.toLowerCase().includes(needle) ||
      (feature.intent ?? '').toLowerCase().includes(needle)
    ) {
      results.push({ kind: 'feature', id: feature.id, label: feature.name })
    }
    for (const element of feature.elements ?? []) {
      if (
        element.id.toLowerCase().includes(needle) ||
        (element.description ?? '').toLowerCase().includes(needle) ||
        (element.selector ?? '').toLowerCase().includes(needle) ||
        (element.name ?? '').toLowerCase().includes(needle)
      ) {
        results.push({
          kind: 'element',
          id: `${feature.id}.${element.id}`,
          label: element.description ?? element.selector,
        })
      }
    }
    for (const flow of feature.flows ?? []) {
      if (flow.id.toLowerCase().includes(needle) || flow.name.toLowerCase().includes(needle)) {
        results.push({ kind: 'flow', id: `${feature.id}.${flow.id}`, label: flow.name })
      }
    }
  }
  return results
}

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

function showFeature(map, id) {
  const { feature, flowId } = resolveFeatureRef(map, id)
  if (!feature) {
    log.fail(`Unknown feature "${id}"`)
    return 1
  }
  log.title(`${feature.name} (${feature.id})`)
  log.info(`route: ${feature.route}`)
  log.info(`intent: ${feature.intent}`)
  if (feature.preconditions?.length) log.info(`preconditions: ${feature.preconditions.join('; ')}`)
  if (feature.elements?.length) {
    log.title('Elements')
    for (const element of feature.elements) {
      const selector = element.selector
        ? element.selector
        : `role=${element.role} name=${element.name}`
      log.info(`  @${element.id}  ${paint('dim', selector)}  ${paint('dim', element.source)}`)
    }
  }
  const flows = flowId ? feature.flows.filter((flow) => flow.id === flowId) : feature.flows
  for (const flow of flows) {
    log.title(`Flow ${feature.id}.${flow.id} — ${flow.name}${flow.mutating ? paint('yellow', ' [mutating]') : ''}`)
    for (const [index, step] of (flow.steps ?? []).entries()) {
      log.info(`  ${index + 1}. ${JSON.stringify(step)}`)
    }
  }
  return 0
}

function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2), ['json', 'quiet'])
  const command = positionals[0] ?? 'check'
  const map = loadFeatureMap()

  if (command === 'check') {
    const { errors, warnings } = checkMap(map)
    if (flags.json) {
      console.log(JSON.stringify({ errors, warnings }, null, 2))
    } else {
      log.title('Feature map drift check')
      for (const warning of warnings) log.warn(warning)
      for (const error of errors) log.fail(error)
      if (!errors.length) log.ok(`In sync: ${map.routes.length} routes, ${map.features.length} features`)
    }
    process.exitCode = errors.length ? 1 : 0
    return
  }

  if (command === 'sync') {
    const { added, marked } = syncMap(map)
    writeJson(FEATURE_MAP_PATH, map)
    renderToDisk(map)
    const pages = renderFeaturePages(map)
    log.title('Feature map sync')
    for (const path of added) log.warn(`Added route stub for ${path} (needs enrichment)`)
    for (const path of marked) log.warn(`Marked route stale: ${path}`)
    if (!added.length && !marked.length) log.ok('No route-level drift found')
    log.ok(`Rendered ${FEATURE_MAP_MD_PATH}`)
    log.ok(`Rendered ${pages} feature page(s) to ${FEATURE_PAGES_DIR}`)
    const { errors } = checkMap(map)
    if (errors.length) {
      log.warn(`${errors.length} drift item(s) remain — enrich the map and re-run check`)
    }
    return
  }

  if (command === 'render') {
    renderToDisk(map)
    const pages = renderFeaturePages(map)
    log.ok(`Rendered ${FEATURE_MAP_MD_PATH}`)
    log.ok(`Rendered ${pages} feature page(s) to ${FEATURE_PAGES_DIR}`)
    return
  }

  if (command === 'find') {
    const query = positionals.slice(1).join(' ') || flags.query
    if (!query) {
      log.fail('Usage: feature-map.mjs find "<query>"')
      process.exitCode = 1
      return
    }
    const results = findMatches(map, query)
    if (!results.length) {
      log.warn(`No matches for "${query}"`)
      return
    }
    for (const result of results) {
      log.info(`${paint('dim', result.kind.padEnd(8))} ${result.id}  ${paint('dim', result.label ?? '')}`)
    }
    return
  }

  if (command === 'show') {
    const id = positionals[1]
    if (!id) {
      log.fail('Usage: feature-map.mjs show <featureId[.flowId]>')
      process.exitCode = 1
      return
    }
    process.exitCode = showFeature(map, id)
    return
  }

  log.fail(`Unknown command "${command}" (use check | sync | render | find | show)`)
  process.exitCode = 1
}

main()
