import { test } from '@japa/runner'
import env from '#start/env'
import Api from '#models/api'
import ApiConnection from '#models/api_connection'
import ApiConnectionService from '#services/api_connection_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'

const runsOnPostgres = env.get('DB_CONNECTION') === 'pg'

test.group('API connection concurrency', () => {
  test('concurrent first saves for one API both succeed and leave one row', async ({ assert }) => {
    const { run } = await createTenantWithUser(`connection-race-${Date.now()}@example.com`)
    const service = new ApiConnectionService()

    for (let round = 0; round < 20; round++) {
      const api = await run(() =>
        Api.create({ name: `Race ${round}`, docsUrl: 'https://race.example.com' })
      )
      await Promise.all(
        [0, 1].map((attempt) =>
          run(() =>
            service.save(api.publicId, {
              sandboxUrl: 'https://sandbox.race.example.com',
              connectionHeaders: [{ name: 'Authorization', value: `token-${attempt}` }],
            })
          )
        )
      )

      const count = await run(() =>
        ApiConnection.query().where('apiId', api.id).count('* as total')
      )
      assert.equal(Number(count[0].$extras.total), 1)
    }
  }).skip(!runsOnPostgres, 'Runs against Postgres only: DB_CONNECTION=pg after migration:run')
})
