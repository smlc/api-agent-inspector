import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Api from '#models/api'
import CreateEvaluationService from '#services/create_evaluation_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) {
    throw new Error('Inertia page payload not found in response')
  }
  return JSON.parse(match[1]) as Record<string, any>
}

test.group('Overview evaluations', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('returns no recent evaluations when none exist', async ({ client, assert }) => {
    const { user } = await createTenantWithUser()

    const response = await client.get('/dashboard/overview').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.deepEqual(page.props.recentEvaluations, [])
  })

  test('returns created evaluations for the recent evaluations section', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })

      await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
          sandbox: { url: 'https://sandbox.acme.com' },
        },
        user.id
      )
    })

    const response = await client.get('/dashboard/overview').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.lengthOf(page.props.recentEvaluations, 1)
    assert.equal(page.props.recentEvaluations[0].api, 'Acme Payments')
    assert.equal(page.props.recentEvaluations[0].status, 'Queued')
    assert.equal(page.props.recentEvaluations[0].tasks, '0/1 complete')
  })
})
