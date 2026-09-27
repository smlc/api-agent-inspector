import { assert } from '@japa/assert'
import app from '@adonisjs/core/services/app'
import type { Config } from '@japa/runner/types'
import net from 'node:net'
import { apiClient } from '@japa/api-client'
import { pluginAdonisJS } from '@japa/plugin-adonisjs'
import { dbAssertions } from '@adonisjs/lucid/plugins/db'
import testUtils from '@adonisjs/core/services/test_utils'
import { browserClient } from '@japa/browser-client'
import { authApiClient } from '@adonisjs/auth/plugins/api_client'
import { sessionApiClient } from '@adonisjs/session/plugins/api_client'
import { authBrowserClient } from '@adonisjs/auth/plugins/browser_client'
import { sessionBrowserClient } from '@adonisjs/session/plugins/browser_client'
import { fakeDispatchWorker } from '#tests/helpers/fake_dispatch_worker'

/**
 * This file is imported by the "bin/test.ts" entrypoint file
 */

/**
 * Bind the test HTTP server to the IPv4 loopback on a free port, so tests
 * stay independent from the developer's shell environment and never touch
 * port 3333, which is reserved for the permanently running dev server.
 */
async function resolveBaseURL() {
  const port = await new Promise<number>((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Could not allocate a free port'))
        return
      }
      const { port: freePort } = address
      server.close(() => resolve(freePort))
    })
  })

  process.env.HOST = '127.0.0.1'
  process.env.PORT = String(port)
  return `http://127.0.0.1:${port}`
}

const baseURL = await resolveBaseURL()

/**
 * Configure Japa plugins in the plugins array.
 * Learn more - https://japa.dev/docs/runner-config#plugins-optional
 */
export const plugins: Config['plugins'] = [
  assert(),
  apiClient(baseURL),
  pluginAdonisJS(app),
  dbAssertions(app),
  sessionApiClient(app),
  authApiClient(app),
  browserClient({ runInSuites: ['browser'] }),
  sessionBrowserClient(app),
  authBrowserClient(app),
]

/**
 * Configure lifecycle function to run before and after all the
 * tests.
 *
 * The setup functions are executed before all the tests
 * The teardown functions are executed after all the tests
 */
export const runnerHooks: Required<Pick<Config, 'setup' | 'teardown'>> = {
  setup: [
    /**
     * The control plane dispatches evaluations to the Dispatch Worker during
     * tests, pointing at this fake worker (see .env.test DISPATCH_WORKER_URL).
     */
    async () => {
      await fakeDispatchWorker.start()
      return async () => {
        await fakeDispatchWorker.stop()
      }
    },
  ],
  teardown: [],
}

/**
 * Configure suites by tapping into the test suite instance.
 * Learn more - https://japa.dev/docs/test-suites#lifecycle-hooks
 */
export const configureSuite: Config['configureSuite'] = (suite) => {
  if (['browser', 'functional', 'e2e'].includes(suite.name)) {
    return suite.setup(() => testUtils.httpServer().start())
  }
}
