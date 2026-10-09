import app from '@adonisjs/core/services/app'
import env from '#start/env'
import { defineConfig } from '@adonisjs/lucid'

const isPostgres = env.get('DB_CONNECTION') === 'pg'

function requirePg<T extends string | number>(name: string, value: T | undefined): T {
  if (isPostgres && (value === undefined || value === '')) {
    throw new Error(`${name} is required when DB_CONNECTION=pg`)
  }
  return value as T
}

function pgConnection(host: string, port: number) {
  return {
    host,
    port,
    user: requirePg('DB_USER', env.get('DB_USER')),
    password: requirePg('DB_PASSWORD', env.get('DB_PASSWORD')),
    database: requirePg('DB_DATABASE', env.get('DB_DATABASE')),
    ssl: env.get('DB_SSL', false) ? { rejectUnauthorized: true } : false,
  }
}

const dbConfig = defineConfig({
  /**
   * Default connection used for all queries.
   */
  connection: env.get('DB_CONNECTION', 'sqlite'),

  connections: {
    /**
     * SQLite connection (default, for local development and tests).
     */
    sqlite: {
      client: 'better-sqlite3',

      connection: {
        /**
         * Database file location.
         *
         * Tests override this (see .env.test) so that test suites —
         * which reset migrations in their teardown — never touch the
         * development database.
         */
        filename: env.get('DB_FILE', app.tmpPath('db.sqlite3')),
      },

      /**
       * Required by Knex for SQLite defaults.
       */
      useNullAsDefault: true,

      migrations: {
        /**
         * Sort migration files naturally by filename.
         */
        naturalSort: true,

        /**
         * Paths containing migration files.
         */
        paths: ['database/migrations'],
      },
    },

    /**
     * PostgreSQL runtime connection. Uses the pooled Neon endpoint in production.
     */
    pg: {
      client: 'pg',
      connection: pgConnection(
        requirePg('DB_HOST', env.get('DB_HOST')),
        requirePg('DB_PORT', env.get('DB_PORT'))
      ),
      migrations: {
        naturalSort: true,
        paths: ['database/migrations'],
      },
      debug: app.inDev,
    },

    /**
     * PostgreSQL migration connection. Uses the direct Neon endpoint in production.
     * Run with: node ace migration:run --force --connection=pgMigrations
     * Falls back to DB_HOST/DB_PORT when DB_MIGRATION_HOST is unset (local compose).
     */
    pgMigrations: {
      client: 'pg',
      connection: pgConnection(
        requirePg('DB_HOST', env.get('DB_MIGRATION_HOST') ?? env.get('DB_HOST')),
        requirePg('DB_PORT', env.get('DB_MIGRATION_PORT') ?? env.get('DB_PORT'))
      ),
      migrations: {
        naturalSort: true,
        paths: ['database/migrations'],
      },
    },
  },
})

export default dbConfig
