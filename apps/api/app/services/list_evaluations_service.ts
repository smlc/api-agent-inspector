import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { EvaluationStatus } from '@api-agent-inspector/shared'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRun from '#models/evaluation_run'
import { TenantContext } from '#services/tenant_context'

export const evaluationListLimit = 50

export type RunOutcome =
  'completed' | 'passed' | 'failed' | 'partial' | 'running' | 'queued' | 'not_run'
export type EvaluationDisplayStatus =
  'queued' | 'running' | 'completed' | 'failed' | 'timed_out' | 'cancelled'
export type EvaluationTab = 'running' | 'completed' | 'failed' | 'cancelled'

export type AgentTaskOutcome = {
  label: string
  outcome: RunOutcome
}

export type AgentDetail = {
  id: string
  name: string
  completed: number
  total: number
  tasks: AgentTaskOutcome[]
}

export type EvaluationListRow = {
  id: string
  apiId: string
  status: EvaluationDisplayStatus
  statusLabel: string
  tab: EvaluationTab
  score: number | null
  runs: RunOutcome[]
  when: string
  started: string
  agents: AgentDetail[] | null
}

const displayStatuses: Record<
  EvaluationStatus,
  { status: EvaluationDisplayStatus; label: string; tab: EvaluationTab }
> = {
  queued: { status: 'queued', label: 'Queued', tab: 'running' },
  provisioning: { status: 'running', label: 'Running', tab: 'running' },
  running: { status: 'running', label: 'Running', tab: 'running' },
  grading: { status: 'running', label: 'Running', tab: 'running' },
  collecting_evidence: { status: 'running', label: 'Running', tab: 'running' },
  completed: { status: 'completed', label: 'Completed', tab: 'completed' },
  failed: { status: 'failed', label: 'Failed', tab: 'failed' },
  timed_out: { status: 'timed_out', label: 'Timed out', tab: 'failed' },
  cancelled: { status: 'cancelled', label: 'Cancelled', tab: 'cancelled' },
}

const agentNames: Record<string, string> = {
  'codex': 'Codex',
  'claude-code': 'Claude Code',
  'opencode': 'OpenCode',
}

const areaLabels: Record<string, string> = {
  core: 'Core',
  sdk: 'SDK',
  errors: 'Errors',
  webhooks: 'Webhooks',
}

interface LatestAttempt {
  attempt: number
  outcome: string | null
  result: unknown
}

function parseResult(value: unknown): { outcome?: string; graderStatus?: string | null } | null {
  const parsed = typeof value === 'string' ? safeJsonParse(value) : value
  return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
}

function safeJsonParse(value: string) {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function runOutcome(run: EvaluationRun, attempt: LatestAttempt | undefined): RunOutcome {
  const result = attempt?.outcome ? parseResult(attempt.result) : null

  if (result) {
    if (result.graderStatus === 'pass') return 'passed'
    if (result.graderStatus === 'partial') return 'partial'
    if (result.graderStatus === 'fail') return 'failed'
    if (result.outcome === 'completed') return 'completed'
    if (result.outcome === 'failed' || result.outcome === 'timed_out') return 'failed'
    return 'not_run'
  }

  if (run.status === 'queued' || run.status === 'claimed') return 'queued'
  if (['provisioning', 'running', 'grading'].includes(run.status)) return 'running'
  return 'not_run'
}

function startedLabel(createdAt: DateTime, now: DateTime) {
  const minutes = Math.max(0, Math.round(now.diff(createdAt, 'minutes').minutes))
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`

  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`

  return createdAt.toFormat('MMM d')
}

export default class ListEvaluationsService {
  async handle(now: DateTime = DateTime.now()) {
    const tenantId = TenantContext.getIdOrFail()
    const [apis, evaluations] = await Promise.all([
      Api.query().orderBy('name', 'asc'),
      Evaluation.query()
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(evaluationListLimit),
    ])

    const apisById = new Map(apis.map((api) => [api.id, api]))
    const evaluationIds = evaluations.map((evaluation) => evaluation.id)
    const runs = evaluationIds.length
      ? await EvaluationRun.query().whereIn('evaluationId', evaluationIds).orderBy('id', 'asc')
      : []
    const runIds = runs.map((run) => run.id)
    const latestAttempts = await this.latestAttemptsByRun(runIds, tenantId)

    const runsByEvaluation = new Map<number, EvaluationRun[]>()
    for (const run of runs) {
      const evaluationRuns = runsByEvaluation.get(run.evaluationId) ?? []
      evaluationRuns.push(run)
      runsByEvaluation.set(run.evaluationId, evaluationRuns)
    }

    const expandedEvaluationIds = new Set<number>()
    const expandedApiIds = new Set<number>()
    for (const evaluation of evaluations) {
      if (evaluation.status !== 'completed' || expandedApiIds.has(evaluation.apiId)) continue
      expandedApiIds.add(evaluation.apiId)
      expandedEvaluationIds.add(evaluation.id)
    }

    const rows: EvaluationListRow[] = evaluations.map((evaluation) => {
      const evaluationRuns = runsByEvaluation.get(evaluation.id) ?? []
      const outcomes = new Map(
        evaluationRuns.map((run) => [run.id, runOutcome(run, latestAttempts.get(run.id))])
      )
      const display = displayStatuses[evaluation.status as EvaluationStatus]
      const api = apisById.get(evaluation.apiId)

      return {
        id: evaluation.publicId,
        apiId: api?.publicId ?? '',
        status: display.status,
        statusLabel: display.label,
        tab: display.tab,
        score: null,
        runs: evaluationRuns.map((run) => outcomes.get(run.id) ?? 'not_run'),
        when: evaluation.createdAt.toFormat('MMM d, HH:mm'),
        started: startedLabel(evaluation.createdAt, now),
        agents: expandedEvaluationIds.has(evaluation.id)
          ? this.agentDetails(evaluationRuns, outcomes)
          : null,
      }
    })

    return {
      apis: apis.map((api) => ({ id: api.publicId, name: api.name })),
      evaluations: rows,
    }
  }

  private agentDetails(runs: EvaluationRun[], outcomes: Map<number, RunOutcome>): AgentDetail[] {
    const byAgent = new Map<string, EvaluationRun[]>()
    for (const run of runs) {
      const agentRuns = byAgent.get(run.agentId) ?? []
      agentRuns.push(run)
      byAgent.set(run.agentId, agentRuns)
    }

    return [...byAgent.entries()].map(([agentId, agentRuns]) => {
      const sorted = [...agentRuns].sort((a, b) => a.taskKey.localeCompare(b.taskKey))
      const tasks = sorted.map((run) => ({
        label: areaLabels[run.taskKey.split('.')[0]] ?? run.taskKey,
        outcome: outcomes.get(run.id) ?? 'not_run',
      }))

      return {
        id: agentId,
        name: agentNames[agentId] ?? agentId,
        completed: tasks.filter((task) => task.outcome === 'passed' || task.outcome === 'completed')
          .length,
        total: tasks.length,
        tasks,
      }
    })
  }

  private async latestAttemptsByRun(runIds: number[], tenantId: string) {
    const latest = new Map<number, LatestAttempt & { runId: number }>()
    if (runIds.length === 0) return new Map<number, LatestAttempt>()

    const rows = await db
      .from('evaluation_run_attempts as attempts')
      .leftJoin('evaluation_run_results as results', (join) =>
        join
          .on('results.evaluation_run_attempt_id', '=', 'attempts.id')
          .andOnVal('results.tenant_id', '=', tenantId)
      )
      .whereIn('attempts.evaluation_run_id', runIds)
      .where('attempts.tenant_id', tenantId)
      .select(
        'attempts.evaluation_run_id as runId',
        'attempts.attempt as attempt',
        'results.outcome as outcome',
        'results.result as result'
      )

    for (const row of rows) {
      const current = latest.get(row.runId)
      if (current && current.attempt >= row.attempt) continue
      latest.set(row.runId, {
        runId: row.runId,
        attempt: row.attempt,
        outcome: row.outcome ?? null,
        result: row.result,
      })
    }

    return new Map([...latest.values()].map((attempt) => [attempt.runId, attempt]))
  }
}
