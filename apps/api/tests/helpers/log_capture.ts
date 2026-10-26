import logger from '@adonisjs/core/services/logger'

export interface CapturedLogEntry {
  level: 'info' | 'error'
  msg: string
  fields: Record<string, unknown>
}

const levels = ['info', 'error'] as const

export function captureLogEntries() {
  const entries: CapturedLogEntry[] = []
  const restorers: Array<() => void> = []

  for (const level of levels) {
    const hadOwnMethod = Object.prototype.hasOwnProperty.call(logger, level)
    const original = logger[level]

    ;(logger as unknown as Record<string, unknown>)[level] = (...args: unknown[]) => {
      const [first, second] = args
      const isFields = typeof first === 'object' && first !== null
      entries.push({
        level,
        msg: String(isFields ? second : first),
        fields: isFields ? (first as Record<string, unknown>) : {},
      })
      return (original as (...values: unknown[]) => unknown).apply(logger, args)
    }

    restorers.push(() => {
      if (hadOwnMethod) {
        ;(logger as unknown as Record<string, unknown>)[level] = original
      } else {
        delete (logger as unknown as Record<string, unknown>)[level]
      }
    })
  }

  return {
    entries,
    restore() {
      restorers.forEach((restore) => restore())
    },
  }
}
