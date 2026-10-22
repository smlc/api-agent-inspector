import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import { summaryWindowDays } from '#services/summary_window'

function toDateTime(value: unknown) {
  return value instanceof Date ? DateTime.fromJSDate(value) : DateTime.fromSQL(String(value))
}

export default class ApiSummaryService {
  async handle(now: DateTime = DateTime.now()) {
    const format = Evaluation.query().client!.dialect.dateTimeFormat
    const cutoff = now.minus({ days: summaryWindowDays }).toFormat(format)

    const latestPerApi = Evaluation.query()
      .select('api_id')
      .max('created_at as last_at')
      .groupBy('api_id')

    const [[apiTotals], [evaluatedTotals], [staleTotals]] = await Promise.all([
      Api.query().count('* as total'),
      Evaluation.query().countDistinct('api_id as total'),
      db
        .from(latestPerApi.havingRaw('MAX(created_at) < ?', [cutoff]).as('stale'))
        .count('* as total')
        .min('last_at as oldest'),
    ])

    const stale = Number(staleTotals.total)
    const oldest = staleTotals.oldest
    const oldestStaleDays =
      oldest === null || oldest === undefined
        ? null
        : Math.floor(now.diff(toDateTime(oldest), 'days').days)

    return {
      total: Number(apiTotals.$extras.total),
      recent: Number(evaluatedTotals.$extras.total) - stale,
      stale,
      oldestStaleDays,
    }
  }
}
