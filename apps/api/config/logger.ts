import env from '#start/env'
import app from '@adonisjs/core/services/app'
import { defineConfig, destination, stdSerializers, syncDestination } from '@adonisjs/core/logger'

const loggerConfig = defineConfig({
  /**
   * Default logger name used by ctx.logger and app logger calls.
   */
  default: 'app',

  loggers: {
    app: {
      /**
       * Toggle this logger on/off.
       */
      enabled: true,

      /**
       * Logger name shown in log records.
       */
      name: env.get('APP_NAME'),

      /**
       * Minimum level to output (trace, debug, info, warn, error, fatal).
       */
      level: env.get('LOG_LEVEL'),

      /**
       * Write JSON to stdout in production and a pretty stream in development.
       */
      destination: app.inProduction ? destination(1) : await syncDestination(),

      /**
       * Emit level labels ("info", "error") instead of numeric levels.
       */
      formatters: {
        level: (label) => ({ level: label }),
      },

      /**
       * Serialize `error` objects to type/message/stack.
       */
      serializers: {
        error: stdSerializers.err,
      },
    },
  },
})

export default loggerConfig

/**
 * Inferring types for the list of loggers you have configured
 * in your application.
 */
declare module '@adonisjs/core/types' {
  export interface LoggersList extends InferLoggers<typeof loggerConfig> {}
}
