import { Fragment, useEffect, useState } from 'react'
import { Form, Link } from '@adonisjs/inertia/react'
import { router, usePage } from '@inertiajs/react'
import { type Data } from '@generated/data'
import type { JSONDataTypes } from '@adonisjs/core/types/transformers'
import { Icon } from '~/layouts/dashboard'
import { urlFor } from '~/client'

function evaluationHref(evaluation: EvaluationRow) {
  const base = urlFor('dashboard.evaluations.index')
  return evaluation.apiId ? `${base}#api=${evaluation.apiId}` : base
}

type Trend = 'up' | 'down'

interface Kpi {
  label: string
  value: string
  sub: string
  trend?: { direction: Trend; text: string }
  badge?: { variant: 'running' | 'warning'; text: string }
}

interface ApiRow {
  name: string
  description: string
  initial: string
  score: number
  delta: number
  lastEval: string
  evaluations: number
  status: 'Active' | 'Stale'
}

interface EvaluationRow extends Record<string, JSONDataTypes> {
  id: string
  apiId: string | null
  api: string
  status: 'Queued' | 'Provisioning' | 'Running' | 'Grading' | 'Completed' | 'Failed' | 'Cancelled'
  score: number | null
  tasks: string
  duration: string
  when: string
}

interface Issue {
  severity: 'High' | 'Medium'
  title: string
  api: string
  endpoint: string
  explanation: string
  action: string
}

interface EvaluationSummary {
  total: number
  apiCount: number
  currentPeriod: number
  previousPeriod: number
  active: number
}

interface ApiCoverage {
  total: number
  recent: number
  stale: number
  oldestStaleDays: number | null
}

function buildKpis(summary: EvaluationSummary, apis: ApiCoverage): Kpi[] {
  const delta = summary.currentPeriod - summary.previousPeriod
  return [
    {
      label: 'Agent readiness',
      value: '78/100',
      sub: 'Good — most agent tasks pass',
      trend: { direction: 'up', text: '+6 vs last period' },
    },
    {
      label: 'Evaluations',
      value: String(summary.total),
      sub: `${summary.apiCount} ${summary.apiCount === 1 ? 'API' : 'APIs'} included in scoring`,
      trend:
        delta === 0
          ? undefined
          : {
              direction: delta > 0 ? 'up' : 'down',
              text: `${delta > 0 ? '+' : ''}${delta} vs last period`,
            },
      badge:
        summary.active > 0
          ? { variant: 'running', text: `${summary.active} in progress` }
          : undefined,
    },
    {
      label: 'APIs monitored',
      value: String(apis.total),
      sub: `${apis.recent} with recent evaluation data`,
      badge:
        apis.stale > 0
          ? {
              variant: 'warning',
              text: `${apis.stale} stale · ${apis.oldestStaleDays}d since last eval`,
            }
          : undefined,
    },
  ]
}

const readinessTrend = [
  64, 65, 63, 66, 68, 67, 70, 69, 71, 73, 72, 70, 74, 76, 75, 77, 76, 74, 73, 75, 76, 78, 77, 79,
  78, 76, 77, 78, 77, 78,
]

const chartMeta = {
  width: 760,
  height: 260,
  padLeft: 36,
  padRight: 16,
  padTop: 12,
  padBottom: 28,
  min: 55,
  max: 82,
}

function buildChart(data: number[]) {
  const { width, padLeft, padRight, padTop, padBottom, min, max } = chartMeta
  const innerW = width - padLeft - padRight
  const innerH = chartMeta.height - padTop - padBottom
  const x = (i: number) => padLeft + (i / (data.length - 1)) * innerW
  const y = (v: number) => padTop + innerH - ((v - min) / (max - min)) * innerH
  const line = data
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
    .join(' ')
  const area = `${line} L ${x(data.length - 1).toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${padLeft} ${(padTop + innerH).toFixed(1)} Z`
  return { x, y, line, area, baseY: padTop + innerH }
}

const chart = buildChart(readinessTrend)
const lastPoint = {
  x: chart.x(readinessTrend.length - 1),
  y: chart.y(readinessTrend[readinessTrend.length - 1]),
}

const yTicks = [60, 70, 80]
const xLabels = [
  { i: 0, text: 'Aug 18' },
  { i: Math.floor(readinessTrend.length / 2), text: 'Sep 1' },
  { i: readinessTrend.length - 1, text: 'Sep 17' },
]

const apis: ApiRow[] = [
  {
    name: 'Acme Payments',
    description: 'Payment processing & payouts',
    initial: 'AP',
    score: 82,
    delta: 4,
    lastEval: '2d ago',
    evaluations: 6,
    status: 'Active',
  },
  {
    name: 'Acme Communications',
    description: 'SIP & messaging platform',
    initial: 'AC',
    score: 74,
    delta: -2,
    lastEval: '1d ago',
    evaluations: 4,
    status: 'Active',
  },
  {
    name: 'Acme Identity',
    description: 'Auth & user management',
    initial: 'AI',
    score: 61,
    delta: 1,
    lastEval: '9d ago',
    evaluations: 3,
    status: 'Active',
  },
  {
    name: 'Acme Search',
    description: 'Full-text search service',
    initial: 'AS',
    score: 45,
    delta: -6,
    lastEval: '32d ago',
    evaluations: 2,
    status: 'Stale',
  },
]

const issues: Issue[] = [
  {
    severity: 'High',
    title: 'Missing pagination information',
    api: 'Acme Communications',
    endpoint: 'GET /calls',
    explanation: 'Agents cannot page through call logs and stop after the first page.',
    action: 'Add pagination task',
  },
  {
    severity: 'High',
    title: 'Ambiguous error responses',
    api: 'Acme Payments',
    endpoint: 'POST /payments',
    explanation: '422 responses lack field-level errors, so agents retry blindly.',
    action: 'Inspect evidence',
  },
  {
    severity: 'Medium',
    title: 'Authentication docs unclear',
    api: 'Acme Identity',
    endpoint: 'POST /oauth/token',
    explanation: 'Agent needed 3 attempts to obtain a working access token.',
    action: 'View task results',
  },
  {
    severity: 'Medium',
    title: 'Inconsistent schema naming',
    api: 'Acme Search',
    endpoint: 'GET /search',
    explanation: 'Responses use camelCase while the docs use snake_case.',
    action: 'Create recommendation',
  },
]

function TrendPill({ direction, text }: { direction: Trend; text: string }) {
  return (
    <span className={`trend trend--${direction}`}>
      {direction === 'up' ? '▲' : '▼'} {text}
    </span>
  )
}

function ReadinessChart() {
  return (
    <svg
      className="chart-svg"
      viewBox={`0 0 ${chartMeta.width} ${chartMeta.height}`}
      role="img"
      aria-label="Overall agent readiness over the last 30 days"
    >
      {yTicks.map((tick) => (
        <g key={tick}>
          <line
            className="chart-grid-line"
            x1={chartMeta.padLeft}
            x2={chartMeta.width - chartMeta.padRight}
            y1={chart.y(tick)}
            y2={chart.y(tick)}
          />
          <text
            className="chart-axis-text"
            x={chartMeta.padLeft - 8}
            y={chart.y(tick) + 3}
            textAnchor="end"
          >
            {tick}
          </text>
        </g>
      ))}
      {xLabels.map((label) => (
        <text
          key={label.text}
          className="chart-axis-text"
          x={chart.x(label.i)}
          y={chartMeta.height - 8}
          textAnchor={
            label.i === 0 ? 'start' : label.i === readinessTrend.length - 1 ? 'end' : 'middle'
          }
        >
          {label.text}
        </text>
      ))}
      <path className="chart-area" d={chart.area} />
      <path className="chart-line" d={chart.line} />
      {readinessTrend.map((v, i) => (
        <circle key={i} cx={chart.x(i)} cy={chart.y(v)} r="6" fill="transparent" stroke="none">
          <title>{`Sep readiness: ${v}/100`}</title>
        </circle>
      ))}
      {readinessTrend.map((v, i) =>
        i % 5 === 0 || i === readinessTrend.length - 1 ? (
          <circle
            key={`pt-${i}`}
            className={`chart-point${i === readinessTrend.length - 1 ? ' chart-point--last' : ''}`}
            cx={chart.x(i)}
            cy={chart.y(v)}
            r="3"
          >
            <title>{`${v}/100`}</title>
          </circle>
        ) : null
      )}
      <text className="chart-axis-text" x={lastPoint.x - 8} y={lastPoint.y - 10} textAnchor="end">
        78/100
      </text>
    </svg>
  )
}

interface Step {
  num: number
  title: string
  desc: string
  icon: 'link' | 'play' | 'chart'
  active?: boolean
}

const steps: Step[] = [
  {
    num: 1,
    title: 'Add an API',
    desc: 'Connect your API documentation, sandbox and configuration.',
    icon: 'link',
    active: true,
  },
  {
    num: 2,
    title: 'Run an evaluation',
    desc: 'Let coding agents (e.g. Claude Code, Codex) complete realistic integration tasks in isolated environments.',
    icon: 'play',
  },
  {
    num: 3,
    title: 'See results',
    desc: 'Get a readiness score, detailed results and recommendations to improve your API.',
    icon: 'chart',
  },
]

function GetStarted({ onAddApi }: { onAddApi: () => void }) {
  return (
    <div className="get-started">
      <p className="page-header-eyebrow get-started-eyebrow">Workspace / Overview</p>
      <h1 className="get-started-title">Get started</h1>
      <p className="get-started-sub">
        Evaluate your APIs with coding agents in a few simple steps.
      </p>
      <div className="get-started-steps">
        {steps.map((step, index) => (
          <Fragment key={step.num}>
            {index > 0 && (
              <span className="get-started-arrow" aria-hidden="true">
                <Icon name="arrow" size={20} />
              </span>
            )}
            <div className={`get-started-step${step.active ? ' get-started-step--active' : ''}`}>
              <span className={`step-num${step.active ? ' step-num--active' : ''}`}>
                {step.num}
              </span>
              <span className={`step-tile${step.active ? ' step-tile--active' : ''}`}>
                <Icon name={step.icon} size={28} />
              </span>
              {step.active ? (
                <a
                  href="#"
                  className="step-title step-title--link"
                  onClick={(e) => {
                    e.preventDefault()
                    onAddApi()
                  }}
                >
                  {step.title}
                </a>
              ) : (
                <span className="step-title">{step.title}</span>
              )}
              <p className="step-desc">{step.desc}</p>
            </div>
          </Fragment>
        ))}
      </div>
      <button className="btn-primary get-started-cta" type="button" onClick={onAddApi}>
        <Icon name="plus" size={14} />
        Add your first API
      </button>
      <p className="get-started-note">Takes about 2 minutes to set up</p>
    </div>
  )
}

type ApiSummary = {
  name: string
  docsUrl: string
}

function FirstEvaluation({ api }: { api: ApiSummary }) {
  const { flash } = usePage<Data.SharedProps>()
  const [bannerOpen, setBannerOpen] = useState(true)
  const showBanner = bannerOpen && flash.apiCreated

  return (
    <div className="first-eval">
      <p className="page-header-eyebrow first-eval-eyebrow">Workspace / Overview</p>
      {showBanner && (
        <div className="first-eval-banner" role="status">
          <span className="first-eval-banner-icon" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
          <div>
            <p className="first-eval-banner-title">API created successfully</p>
            <p className="first-eval-banner-sub">{flash.apiCreated}</p>
          </div>
          <button
            className="first-eval-banner-close"
            type="button"
            aria-label="Dismiss"
            onClick={() => setBannerOpen(false)}
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      )}
      <h1 className="first-eval-title">Run your first evaluation</h1>
      <p className="first-eval-sub">
        Your API is ready. Let&rsquo;s run an evaluation with coding agents.
      </p>
      <div className="first-eval-card">
        <span className="first-eval-avatar" aria-hidden="true">
          {api.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="first-eval-card-meta">
          <span className="first-eval-card-name">{api.name}</span>
          <a href={api.docsUrl} target="_blank" rel="noreferrer" className="first-eval-card-docs">
            <Icon name="link" size={14} />
            {api.docsUrl}
            <span className="first-eval-docs-external">
              <Icon name="external" size={12} />
            </span>
          </a>
        </div>
        <span className="badge badge--completed first-eval-badge">
          <span className="badge-dot" />
          Connected
        </span>
      </div>
      <Link route="dashboard.evaluations.new" className="btn-primary first-eval-cta">
        <Icon name="play" size={14} />
        Run first evaluation
      </Link>
      <p className="first-eval-note">
        We&rsquo;ll use your API docs and sandbox to test realistic agent tasks.
      </p>
    </div>
  )
}

type OverviewProps = Record<string, JSONDataTypes> & {
  api: { name: string; docsUrl: string } | null
  apiSummary: ApiCoverage
  evaluationSummary: EvaluationSummary
  recentEvaluations: EvaluationRow[]
}

export default function Overview({
  api,
  apiSummary,
  evaluationSummary,
  recentEvaluations,
}: OverviewProps) {
  const [createOpen, setCreateOpen] = useState(false)
  const hasEvaluations = recentEvaluations.length > 0

  return (
    <>
      {api ? (
        hasEvaluations ? (
          <OverviewContent
            evaluations={recentEvaluations}
            apiSummary={apiSummary}
            evaluationSummary={evaluationSummary}
          />
        ) : (
          <FirstEvaluation api={api} />
        )
      ) : (
        <GetStarted onAddApi={() => setCreateOpen(true)} />
      )}
      <CreateApiModal open={createOpen} onClose={() => setCreateOpen(false)} />
    </>
  )
}

function CreateApiModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <>
      <button className="overlay modal-overlay" aria-label="Close dialog" onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-api-title">
        <div className="modal-header">
          <div>
            <h2 className="modal-title" id="create-api-title">
              Create your API
            </h2>
            <p className="modal-sub">Add some basic information to get started.</p>
          </div>
          <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <Form route="dashboard.apis.store" className="modal-form" onSuccess={() => onClose()}>
          {({ processing, errors }) => (
            <>
              <div className="modal-field">
                <label className="modal-label" htmlFor="create-api-name">
                  Name
                </label>
                <input
                  className="modal-input"
                  id="create-api-name"
                  name="name"
                  type="text"
                  placeholder="Acme Payments"
                  data-invalid={errors.name ? 'true' : undefined}
                />
                {errors.name && <div>{errors.name}</div>}
              </div>
              <div className="modal-field">
                <label className="modal-label" htmlFor="create-api-docs-url">
                  Documentation URL
                </label>
                <input
                  className="modal-input"
                  id="create-api-docs-url"
                  name="docsUrl"
                  type="url"
                  placeholder="https://docs.acme.com"
                  data-invalid={errors.docsUrl ? 'true' : undefined}
                />
                {errors.docsUrl && <div>{errors.docsUrl}</div>}
                <p className="modal-hint">
                  We&rsquo;ll use this to understand your API and run evaluations.
                </p>
              </div>
              <div className="modal-actions">
                <button className="btn-outline" type="button" onClick={onClose}>
                  Cancel
                </button>
                <button className="btn-primary" type="submit" disabled={processing}>
                  {processing ? 'Saving…' : 'Continue'}
                </button>
              </div>
            </>
          )}
        </Form>
      </div>
    </>
  )
}

function OverviewContent({
  evaluations,
  apiSummary,
  evaluationSummary,
}: {
  evaluations: EvaluationRow[]
  apiSummary: ApiCoverage
  evaluationSummary: EvaluationSummary
}) {
  return (
    <div className="page-sections">
      <div className="page-header">
        <div>
          <p className="page-header-eyebrow">Workspace / Overview</p>
          <h1 className="page-header-title">Good morning, team</h1>
          <p className="page-header-sub">
            Monitor how your APIs perform with coding agents — readiness, evaluations, and what to
            fix next.
          </p>
        </div>
        <div className="page-header-actions">
          <button className="btn-outline" type="button">
            Last 30 days
            <span className="btn-outline-chevron">
              <Icon name="chevron" size={14} />
            </span>
          </button>
          <Link route="dashboard.evaluations.new" className="btn-primary">
            <Icon name="plus" size={14} />
            New evaluation
          </Link>
        </div>
      </div>

      <div className="kpi-grid">
        {buildKpis(evaluationSummary, apiSummary).map((kpi) => (
          <a
            key={kpi.label}
            href="#"
            className="card card--link card--third"
            onClick={(e) => e.preventDefault()}
          >
            <span className="kpi-label">{kpi.label}</span>
            <div className="kpi-value">{kpi.value}</div>
            <p className="kpi-sub">{kpi.sub}</p>
            <div className="kpi-foot">
              {kpi.trend && <TrendPill direction={kpi.trend.direction} text={kpi.trend.text} />}
              {kpi.badge && (
                <span className={`badge badge--${kpi.badge.variant}`}>
                  <span className="badge-dot" />
                  {kpi.badge.text}
                </span>
              )}
            </div>
          </a>
        ))}
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Readiness trend</h2>
          <div className="page-header-actions">
            <button className="btn-ghost" type="button">
              7D
            </button>
            <button
              className="btn-ghost"
              type="button"
              style={{ background: 'var(--color-soft-blue)', color: 'var(--color-charcoal)' }}
            >
              30D
            </button>
            <button className="btn-ghost" type="button">
              90D
            </button>
          </div>
        </div>
        <ReadinessChart />
      </section>

      <div className="split-grid">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Your APIs</h2>
            <a href="#" className="card-link" onClick={(e) => e.preventDefault()}>
              View all
              <Icon name="chevron" size={12} />
            </a>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>API</th>
                <th>Readiness</th>
                <th>Trend</th>
                <th>Last eval</th>
                <th>Evals</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {apis.map((api) => (
                <tr key={api.name} className="table-row--link">
                  <td>
                    <span className="api-cell">
                      <span className="api-avatar">{api.initial}</span>
                      <span className="api-meta">
                        <span className="api-name">{api.name}</span>
                        <span className="api-desc">{api.description}</span>
                      </span>
                    </span>
                  </td>
                  <td>
                    <span className="table-num">{api.score}/100</span>
                  </td>
                  <td>
                    <TrendPill
                      direction={api.delta >= 0 ? 'up' : 'down'}
                      text={`${api.delta >= 0 ? '+' : ''}${api.delta}`}
                    />
                  </td>
                  <td className="table-muted">{api.lastEval}</td>
                  <td>
                    <span className="table-num">{api.evaluations}</span>
                  </td>
                  <td>
                    <span
                      className={`badge badge--${api.status === 'Active' ? 'completed' : 'warning'}`}
                    >
                      <span className="badge-dot" />
                      {api.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">Issues to fix</h2>
            <span className="badge badge--neutral">
              <span className="badge-dot" />
              {issues.length} open
            </span>
          </div>
          <div className="issue-list">
            {issues.map((issue) => (
              <div key={issue.title} className="issue-item">
                <div className="issue-top">
                  <span className="issue-title">{issue.title}</span>
                  <span
                    className={`badge badge--${issue.severity === 'High' ? 'failed' : 'neutral'}`}
                  >
                    <span className="badge-dot" />
                    {issue.severity}
                  </span>
                </div>
                <p className="issue-desc">{issue.explanation}</p>
                <div className="issue-endpoint">
                  {issue.api} · {issue.endpoint}
                </div>
                <a href="#" className="issue-action" onClick={(e) => e.preventDefault()}>
                  {issue.action}
                  <Icon name="chevron" size={12} />
                </a>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-header">
          <h2 className="card-title">Recent evaluations</h2>
          <a href="#" className="card-link" onClick={(e) => e.preventDefault()}>
            View all
            <Icon name="chevron" size={12} />
          </a>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Evaluation</th>
              <th>API</th>
              <th>Status</th>
              <th>Score</th>
              <th>Tasks</th>
              <th>Duration</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {evaluations.map((evaluation) => (
              <tr
                key={evaluation.id}
                className="table-row--link"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('a')) return
                  router.visit(evaluationHref(evaluation))
                }}
              >
                <td>
                  <Link href={evaluationHref(evaluation)} className="table-num">
                    {evaluation.id}
                  </Link>
                </td>
                <td className="table-muted">{evaluation.api}</td>
                <td>
                  <span className={`badge badge--${evaluation.status.toLowerCase()}`}>
                    <span className="badge-dot" />
                    {evaluation.status}
                  </span>
                </td>
                <td>
                  {evaluation.score === null ? (
                    <span className="table-muted">—</span>
                  ) : (
                    <span className="table-num">{evaluation.score}/100</span>
                  )}
                </td>
                <td className="table-muted">{evaluation.tasks}</td>
                <td>
                  <span className="table-num">{evaluation.duration}</span>
                </td>
                <td className="table-muted">{evaluation.when}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
