import { test } from '@japa/runner'
import { Writable } from 'node:stream'
import { Logger } from '@adonisjs/core/logger'
import loggerConfig from '#config/logger'

function createCaptureStream() {
  const lines: string[] = []
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString())
      callback()
    },
  })
  return { stream, lines }
}

test.group('Logger config', () => {
  test('emits string level labels and serializes error objects', ({ assert }) => {
    const { stream, lines } = createCaptureStream()
    const logger = new Logger({ ...loggerConfig.loggers.app, destination: stream })

    logger.error({ error: new Error('boom') }, 'failed to dispatch evaluation')

    assert.lengthOf(lines, 1)
    const record = JSON.parse(lines[0])
    assert.equal(record.level, 'error')
    assert.equal(record.msg, 'failed to dispatch evaluation')
    assert.equal(record.error.type, 'Error')
    assert.equal(record.error.message, 'boom')
    assert.isString(record.error.stack)
  })

  test('uses no transport target and keeps the level formatter and error serializer', ({
    assert,
  }) => {
    const config = loggerConfig.loggers.app
    assert.isUndefined((config as Record<string, unknown>).transport)
    assert.isFunction(config.formatters?.level)
    assert.isFunction(config.serializers?.error)
  })
})
