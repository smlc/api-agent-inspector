import { DateTime } from 'luxon'
import Api from '#models/api'
import Evaluation from '#models/evaluation'

const recentWindowDays = 30

function toDateTime(value: unknown) {
  return value instanceof Date ? DateTime.fromJSDate(value) : DateTime.fromSQL(String(value))
}

export default class ApiSummaryService {
  async handle(now = DateTime.now()) {
    const format = Evaluation.query().client!.dialect.dateTimeFormat
    const cutoff = now.minus({ days: recentWindowDays }).toFormat(format)

    const [[apiTotals], [evaluatedTotals], staleRows] = await Promise.all([
      Api.query().count('* as total'),
      Evaluation.query().countDistinct('api_id as total'),
      Evaluation.query()
        .select('api_id')
        .max('created_at as last_at')
        .groupBy('api_id')
        .havingRaw('MAX(created_at) < ?', [cutoff])
        .orderBy('last_at', 'asc'),
    ])

    const oldestStale = staleRows[0]?.$extras.last_at
    const oldestStaleDays =
      oldestStale === undefined ? null : Math.round(now.diff(toDateTime(oldestStale), 'days').days)

    return {
      total: Number(apiTotals.$extras.total),
      recent: Number(evaluatedTotals.$extras.total) - staleRows.length,
      stale: staleRows.length,
      oldestStaleDays,
    }
  }
}
