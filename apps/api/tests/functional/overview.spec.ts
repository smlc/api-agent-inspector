import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { CreateEvaluationRequest } from '@api-agent-inspector/shared'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import CreateEvaluationService from '#services/create_evaluation_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { connectApi } from '#tests/helpers/api_connection'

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
    assert.deepEqual(page.props.evaluationSummary, {
      total: 0,
      apiCount: 0,
      currentPeriod: 0,
      previousPeriod: 0,
      active: 0,
    })
    assert.deepEqual(page.props.apiSummary, {
      total: 0,
      recent: 0,
      stale: 0,
      oldestStaleDays: null,
    })
  })

  test('summarizes API coverage by recency of evaluations', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const input = (apiId: string): CreateEvaluationRequest => ({
        apiId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      const format = Evaluation.query().client!.dialect.dateTimeFormat

      const recent = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(recent)
      const stale = await Api.create({ name: 'Acme Search', docsUrl: 'https://search.acme.com' })
      await connectApi(stale)
      const legacy = await Api.create({ name: 'Acme Legacy', docsUrl: 'https://legacy.acme.com' })
      await connectApi(legacy)
      await Api.create({ name: 'Acme Identity', docsUrl: 'https://id.acme.com' })

      await new CreateEvaluationService().handle(input(recent.publicId), user.id)
      const old = await new CreateEvaluationService().handle(input(stale.publicId), user.id)
      const oldest = await new CreateEvaluationService().handle(input(legacy.publicId), user.id)

      await db
        .from('evaluations')
        .where('id', old.evaluation.id)
        .update({ created_at: DateTime.now().minus({ days: 45 }).toFormat(format) })
      await db
        .from('evaluations')
        .where('id', oldest.evaluation.id)
        .update({ created_at: DateTime.now().minus({ days: 70 }).toFormat(format) })
    })

    const response = await client.get('/dashboard/overview').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.deepEqual(page.props.apiSummary, {
      total: 4,
      recent: 1,
      stale: 2,
      oldestStaleDays: 70,
    })
  })

  test('summarizes evaluation totals, trend periods, and active runs', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)
      const input: CreateEvaluationRequest = {
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      }

      const finished = await new CreateEvaluationService().handle(input, user.id)
      await new CreateEvaluationService().handle(input, user.id)
      const older = await new CreateEvaluationService().handle(input, user.id)

      const format = Evaluation.query().client!.dialect.dateTimeFormat
      await db
        .from('evaluations')
        .where('id', older.evaluation.id)
        .update({ created_at: DateTime.now().minus({ days: 45 }).toFormat(format) })
      await db
        .from('evaluations')
        .where('id', finished.evaluation.id)
        .update({ status: 'completed' })
    })

    const response = await client.get('/dashboard/overview').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.deepEqual(page.props.evaluationSummary, {
      total: 3,
      apiCount: 1,
      currentPeriod: 2,
      previousPeriod: 1,
      active: 2,
    })
  })

  test('returns created evaluations for the recent evaluations section', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)

      await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        },
        user.id
      )
    })

    const response = await client.get('/dashboard/overview').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.props.evaluationSummary.total, 1)
    assert.lengthOf(page.props.recentEvaluations, 1)
    assert.equal(page.props.recentEvaluations[0].api, 'Acme Payments')
    assert.equal(page.props.recentEvaluations[0].status, 'Queued')
    assert.equal(page.props.recentEvaluations[0].tasks, '0/1 complete')
  })
})
