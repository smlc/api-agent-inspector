import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { EvaluationStatus } from '@api-agent-inspector/shared'
import Evaluation from '#models/evaluation'

const activeStatuses: EvaluationStatus[] = [
  'queued',
  'provisioning',
  'running',
  'grading',
  'collecting_evidence',
]

export default class EvaluationSummaryService {
  async handle(now = DateTime.now()) {
    const query = Evaluation.query()
    const format = query.client!.dialect.dateTimeFormat
    const currentPeriodStart = now.minus({ days: 30 }).toFormat(format)
    const previousPeriodStart = now.minus({ days: 60 }).toFormat(format)
    const activePlaceholders = activeStatuses.map(() => '?').join(', ')

    const [row] = await query.select(
      db.raw('COUNT(*) AS total'),
      db.raw('COUNT(DISTINCT api_id) AS api_count'),
      db.raw('SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS current_period', [
        currentPeriodStart,
      ]),
      db.raw(
        'SUM(CASE WHEN created_at >= ? AND created_at < ? THEN 1 ELSE 0 END) AS previous_period',
        [previousPeriodStart, currentPeriodStart]
      ),
      db.raw(
        `SUM(CASE WHEN status IN (${activePlaceholders}) THEN 1 ELSE 0 END) AS active`,
        activeStatuses
      )
    )

    const totals = row.$extras

    return {
      total: Number(totals.total),
      apiCount: Number(totals.api_count),
      currentPeriod: Number(totals.current_period),
      previousPeriod: Number(totals.previous_period),
      active: Number(totals.active),
    }
  }
}
