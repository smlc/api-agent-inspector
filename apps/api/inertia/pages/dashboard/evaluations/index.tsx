import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@adonisjs/inertia/react'
import { router } from '@inertiajs/react'
import type { JSONDataTypes } from '@adonisjs/core/types/transformers'
import { Icon } from '~/layouts/dashboard'

type RunOutcome = 'completed' | 'passed' | 'failed' | 'partial' | 'running' | 'queued' | 'not_run'
type EvaluationStatus = 'queued' | 'running' | 'completed' | 'failed' | 'timed_out' | 'cancelled'
type EvaluationTab = 'running' | 'completed' | 'failed' | 'cancelled'
type Tab = 'all' | EvaluationTab

type ApiOption = {
  id: string
  name: string
}

type AgentDetail = {
  id: string
  name: string
  completed: number
  total: number
  tasks: { label: string; outcome: RunOutcome }[]
}

type EvaluationRow = {
  id: string
  apiId: string
  status: EvaluationStatus
  statusLabel: string
  tab: EvaluationTab
  score: number | null
  runs: RunOutcome[]
  when: string
  started: string
  agents: AgentDetail[] | null
}

type Props = Record<string, JSONDataTypes> & {
  apis: ApiOption[]
  evaluations: EvaluationRow[]
}

type View = {
  api: string
  tab: Tab
  open: boolean
}

const tabs: { key: Tab; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'running', label: 'Running' },
  { key: 'completed', label: 'Completed' },
  { key: 'failed', label: 'Failed' },
]

const legend: { status: EvaluationStatus; label: string }[] = [
  { status: 'completed', label: 'Completed' },
  { status: 'running', label: 'Running' },
  { status: 'queued', label: 'Queued' },
  { status: 'failed', label: 'Failed' },
  { status: 'timed_out', label: 'Timed out' },
  { status: 'cancelled', label: 'Cancelled' },
]

const runLabels: Record<RunOutcome, string> = {
  completed: 'Completed',
  passed: 'Passed',
  failed: 'Failed',
  partial: 'Partial',
  running: 'Running',
  queued: 'Queued',
  not_run: 'Not run',
}

const pollIntervalMs = 5000

const map = {
  top: 24,
  apiLeft: 24,
  apiWidth: 200,
  apiHeight: 100,
  tileLeft: 24,
  tileGap: 370,
  tileTop: 95,
  evalLeft: 270,
  evalWidth: 220,
  evalHeight: 56,
  evalPitch: 68,
  agentLeft: 566,
  agentWidth: 340,
  agentHeight: 104,
  agentPitch: 116,
  minHeight: 300,
  maxHeight: 420,
}

const defaultView: View = { api: 'all', tab: 'all', open: false }

function readView(): View {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const tab = tabs.find((item) => item.key === params.get('tab'))?.key ?? 'all'
  return { api: params.get('api') || 'all', tab, open: params.has('open') }
}

function writeView(view: View) {
  const params = new URLSearchParams({ api: view.api, tab: view.tab })
  if (view.open) params.set('open', '1')
  window.location.hash = params.toString()
}

function useView() {
  const [view, setView] = useState<View>(defaultView)

  useEffect(() => {
    const sync = () => setView(readView())
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const update = (patch: Partial<View>) => writeView({ ...readView(), ...patch })

  return { view, update }
}

function StatusDot({ status }: { status: EvaluationStatus }) {
  return <i className={`evals-dot evals-dot--${status}`} aria-hidden="true" />
}

function RunStrip({ runs }: { runs: RunOutcome[] }) {
  return (
    <span className="evals-strip">
      {runs.map((outcome, index) => (
        <i
          key={index}
          className={`evals-run evals-run--${outcome}`}
          title={runLabels[outcome]}
          aria-label={runLabels[outcome]}
        />
      ))}
    </span>
  )
}

function ApiFilter({
  apis,
  evaluations,
  selected,
  open,
  onToggle,
  onSelect,
  onClose,
}: {
  apis: ApiOption[]
  evaluations: EvaluationRow[]
  selected: ApiOption | null
  open: boolean
  onToggle: () => void
  onSelect: (id: string) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const wrapper = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [open, onClose])

  const countFor = (apiId: string) => evaluations.filter((e) => e.apiId === apiId).length
  const filtered = apis.filter((api) => api.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <div className="evals-filter" ref={wrapper}>
      <button
        className={`evals-filter-button${selected ? ' evals-filter-button--active' : ''}`}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="evals-filter-label">API:</span>
        <span>{selected ? selected.name : 'All'}</span>
        {selected && (
          <span
            className="evals-filter-clear"
            role="button"
            aria-label="Clear API filter"
            onClick={(event) => {
              event.stopPropagation()
              onSelect('all')
            }}
          >
            <Icon name="close" size={12} />
          </span>
        )}
        <span className="evals-filter-caret">
          <Icon name="chevron" size={12} />
        </span>
      </button>

      {open && (
        <div className="evals-filter-menu" role="listbox">
          <input
            className="evals-filter-search"
            type="search"
            placeholder="Search APIs"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            className={`evals-filter-option${selected ? '' : ' evals-filter-option--selected'}`}
            type="button"
            role="option"
            aria-selected={!selected}
            onClick={() => onSelect('all')}
          >
            <span>All APIs</span>
            <span className="evals-filter-count">{evaluations.length}</span>
          </button>
          {filtered.map((api) => {
            const count = countFor(api.id)
            return (
              <button
                key={api.id}
                className={`evals-filter-option${selected?.id === api.id ? ' evals-filter-option--selected' : ''}`}
                type="button"
                role="option"
                aria-selected={selected?.id === api.id}
                onClick={() => onSelect(api.id)}
              >
                <span>{api.name}</span>
                <span
                  className={`evals-filter-count${count === 0 ? ' evals-filter-count--empty' : ''}`}
                >
                  {count}
                </span>
              </button>
            )
          })}
          {filtered.length === 0 && <p className="evals-filter-empty">No APIs match</p>}
        </div>
      )}
    </div>
  )
}

function ApiTiles({
  apis,
  evaluations,
  onSelect,
}: {
  apis: ApiOption[]
  evaluations: EvaluationRow[]
  onSelect: (id: string) => void
}) {
  if (apis.length === 0) {
    return (
      <div className="evals-canvas evals-canvas--empty">
        <p className="evals-canvas-note">Add an API to see its evaluation map.</p>
      </div>
    )
  }

  return (
    <div className="evals-canvas" style={{ height: map.minHeight }}>
      <div
        className="evals-canvas-inner"
        style={{ width: map.tileLeft + apis.length * map.tileGap, height: map.minHeight }}
      >
        {apis.map((api, index) => {
          const owned = evaluations.filter((e) => e.apiId === api.id)
          const active = owned.filter((e) => e.tab === 'running').length
          return (
            <button
              key={api.id}
              className="evals-node evals-node--tile"
              type="button"
              style={{ left: map.tileLeft + index * map.tileGap, top: map.tileTop }}
              onClick={() => onSelect(api.id)}
            >
              <span className="evals-node-name">{api.name}</span>
              <span className="evals-node-meta">
                {owned.length} {owned.length === 1 ? 'evaluation' : 'evaluations'}
                {active > 0 ? ` · ${active} active` : ''}
              </span>
              <span className="evals-node-score">—</span>
              <span className="evals-node-foot">Open map →</span>
            </button>
          )
        })}
        <p className="evals-canvas-note evals-canvas-note--floating">
          Pick an API in the filter to see its evaluation map
        </p>
      </div>
    </div>
  )
}

function FlowMap({ api, evaluations }: { api: ApiOption; evaluations: EvaluationRow[] }) {
  if (evaluations.length === 0) {
    return (
      <div className="evals-canvas evals-canvas--empty">
        <p className="evals-canvas-note">No evaluations for {api.name} yet.</p>
      </div>
    )
  }

  const expanded = evaluations.flatMap((evaluation, index) =>
    (evaluation.agents ?? []).map((agent, agentIndex) => ({ agent, index, agentIndex }))
  )
  const evalMid = (index: number) => map.top + index * map.evalPitch + map.evalHeight / 2
  const apiCenter = map.top + ((evaluations.length - 1) * map.evalPitch + map.evalHeight) / 2
  const agentTop = (agentIndex: number) => map.top + agentIndex * map.agentPitch

  const innerWidth = expanded.length
    ? map.agentLeft + map.agentWidth + map.top
    : map.evalLeft + map.evalWidth + map.top
  const innerHeight = Math.max(
    map.minHeight,
    map.top + evaluations.length * map.evalPitch,
    map.top + expanded.length * map.agentPitch
  )
  const canvasHeight = Math.min(innerHeight, map.maxHeight)

  const edges: [number, number, number, number][] = [
    ...evaluations.map((_, index): [number, number, number, number] => [
      map.apiLeft + map.apiWidth,
      apiCenter,
      map.evalLeft,
      evalMid(index),
    ]),
    ...expanded.map(({ index, agentIndex }): [number, number, number, number] => [
      map.evalLeft + map.evalWidth,
      evalMid(index),
      map.agentLeft,
      agentTop(agentIndex) + map.agentHeight / 2,
    ]),
  ]

  return (
    <div className="evals-canvas" style={{ height: canvasHeight }}>
      <div className="evals-canvas-inner" style={{ width: innerWidth, height: innerHeight }}>
        <svg
          className="evals-canvas-svg"
          width={innerWidth}
          height={innerHeight}
          aria-hidden="true"
        >
          {edges.map(([x1, y1, x2, y2], index) => (
            <path
              key={index}
              className="evals-edge"
              d={`M${x1} ${y1} C ${x1 + 40} ${y1}, ${x2 - 40} ${y2}, ${x2} ${y2}`}
            />
          ))}
        </svg>

        <div
          className="evals-node evals-node--api"
          style={{ left: map.apiLeft, top: apiCenter - map.apiHeight / 2 }}
        >
          <span className="evals-node-name">{api.name}</span>
          <span className="evals-node-meta">
            {evaluations.length} {evaluations.length === 1 ? 'evaluation' : 'evaluations'}
          </span>
          <span className="evals-node-score">—</span>
        </div>

        {evaluations.map((evaluation, index) => (
          <div
            key={evaluation.id}
            className={`evals-node evals-node--evaluation${evaluation.agents ? ' evals-node--selected' : ''}`}
            style={{ left: map.evalLeft, top: map.top + index * map.evalPitch }}
          >
            <span className="evals-node-row">
              {evaluation.when}
              <StatusDot status={evaluation.status} />
            </span>
            <span className="evals-node-bottom">
              {evaluation.score === null ? (
                <span className="evals-node-value table-muted">—</span>
              ) : (
                <span className="evals-node-value">{evaluation.score}</span>
              )}
              <span className="evals-node-word">{evaluation.statusLabel}</span>
            </span>
          </div>
        ))}

        {expanded.map(({ agent, agentIndex }) => (
          <div
            key={agent.id}
            className="evals-node evals-node--agent"
            style={{ left: map.agentLeft, top: agentTop(agentIndex) }}
          >
            <span className="evals-agent-head">
              <b>{agent.name}</b>
              <span>
                {agent.completed} of {agent.total} completed
              </span>
            </span>
            <span className="evals-agent-chips">
              {agent.tasks.map((task, taskIndex) => (
                <span key={taskIndex} className="evals-agent-chip">
                  <RunStrip runs={[task.outcome]} />
                  {task.label}
                </span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function EvaluationsIndex({ apis, evaluations }: Props) {
  const { view, update } = useView()
  const selected = apis.find((api) => api.id === view.api) ?? null
  const scoped = selected
    ? evaluations.filter((evaluation) => evaluation.apiId === selected.id)
    : evaluations
  const visible =
    view.tab === 'all' ? scoped : scoped.filter((evaluation) => evaluation.tab === view.tab)
  const apisById = useMemo(() => new Map(apis.map((api) => [api.id, api])), [apis])
  const activeTotal = evaluations.filter((evaluation) => evaluation.tab === 'running').length
  const scopedActive = scoped.filter((evaluation) => evaluation.tab === 'running').length
  const hasActive = activeTotal > 0

  useEffect(() => {
    if (!hasActive) return
    const timer = window.setInterval(
      () => router.reload({ only: ['apis', 'evaluations'] }),
      pollIntervalMs
    )
    return () => window.clearInterval(timer)
  }, [hasActive])

  const tabCount = (tab: Tab) =>
    tab === 'all' ? scoped.length : scoped.filter((evaluation) => evaluation.tab === tab).length

  return (
    <div className="page-sections">
      <div className="page-header">
        <h1 className="page-header-title">Evaluations</h1>
        <div className="page-header-actions">
          <Link route="dashboard.evaluations.new" className="btn-primary">
            <Icon name="plus" size={14} />
            New evaluation
          </Link>
        </div>
      </div>

      <div className="evals-body">
        <p className="evals-summary">
          {selected ? (
            <>
              <b>{scoped.length}</b> evaluations for {selected.name} · <b>{scopedActive}</b> active
            </>
          ) : (
            <>
              <b>{evaluations.length}</b> evaluations shown · <b>{activeTotal}</b> active across{' '}
              {apis.length} {apis.length === 1 ? 'API' : 'APIs'}
            </>
          )}
        </p>

        <div className="evals-controls">
          <ApiFilter
            apis={apis}
            evaluations={evaluations}
            selected={selected}
            open={view.open}
            onToggle={() => update({ open: !view.open })}
            onSelect={(id) => update({ api: id, open: false })}
            onClose={() => update({ open: false })}
          />
          <div className="evals-legend">
            {legend.map((item) => (
              <span key={item.status} className="evals-legend-item">
                <StatusDot status={item.status} />
                {item.label}
              </span>
            ))}
          </div>
        </div>

        {selected ? (
          <FlowMap api={selected} evaluations={scoped} />
        ) : (
          <ApiTiles
            apis={apis}
            evaluations={evaluations}
            onSelect={(id) => update({ api: id, tab: 'all' })}
          />
        )}

        <div className="evals-toolbar">
          <div className="evals-tabs" role="tablist">
            {tabs.map((item) => (
              <button
                key={item.key}
                className={`evals-tab${view.tab === item.key ? ' evals-tab--active' : ''}`}
                type="button"
                role="tab"
                aria-selected={view.tab === item.key}
                onClick={() => update({ tab: item.key })}
              >
                {item.label}
                <em>{tabCount(item.key)}</em>
              </button>
            ))}
          </div>
        </div>

        <table className="table">
          <thead>
            <tr>
              <th>Evaluation</th>
              <th>API</th>
              <th>Status</th>
              <th>Score</th>
              <th>Runs</th>
              <th className="evals-cell--end">Started</th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td className="evals-empty" colSpan={6}>
                  {evaluations.length === 0
                    ? 'No evaluations yet'
                    : 'No evaluations for this filter'}
                </td>
              </tr>
            )}
            {visible.map((evaluation) => (
              <tr key={evaluation.id}>
                <td>
                  <div>{evaluation.when}</div>
                  <div className="evals-eval-id">{evaluation.id}</div>
                </td>
                <td className="table-muted">
                  {apisById.get(evaluation.apiId)?.name ?? 'Unknown API'}
                </td>
                <td>
                  <span className="evals-status">
                    <StatusDot status={evaluation.status} />
                    {evaluation.statusLabel}
                  </span>
                </td>
                <td>
                  {evaluation.score === null ? (
                    <span className="table-muted">—</span>
                  ) : (
                    <span className="table-num">{evaluation.score}</span>
                  )}
                </td>
                <td>
                  <RunStrip runs={evaluation.runs} />
                </td>
                <td className="evals-cell--end table-muted">{evaluation.started}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="evals-footer">
          <span>Strip: one dot per agent × task run</span>
          <span>{visible.length} shown</span>
        </div>
      </div>
    </div>
  )
}
