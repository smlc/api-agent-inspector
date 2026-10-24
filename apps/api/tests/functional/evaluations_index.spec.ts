import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { CreateEvaluationRequest } from '@api-agent-inspector/shared'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRun from '#models/evaluation_run'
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

function input(
  apiId: string,
  overrides: Partial<CreateEvaluationRequest> = {}
): CreateEvaluationRequest {
  return {
    apiId,
    agentIds: ['codex'],
    areaIds: ['core'],
    shared: validSharedPins,
    authentication: { method: 'bearer_token' },
    sandbox: { url: 'https://sandbox.acme.com' },
    ...overrides,
  }
}

test.group('Evaluations index', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('lists evaluations with public ids and queued run strips', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await new CreateEvaluationService().handle(input(api.publicId), user.id)
    })

    const response = await client.get('/dashboard/evaluations').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.lengthOf(page.props.evaluations, 1)
    const [row] = page.props.evaluations
    assert.match(row.id, /^eval_/)
    assert.equal(row.status, 'queued')
    assert.equal(row.statusLabel, 'Queued')
    assert.equal(row.tab, 'running')
    assert.isNull(row.score)
    assert.deepEqual(row.runs, ['q'])
    assert.isNull(row.agents)
    assert.match(row.apiId, /^api_/)
    assert.deepEqual(page.props.apis, [{ id: row.apiId, name: 'Acme Payments' }])
    assert.notProperty(row, 'evaluationId')
    assert.notProperty(row, 'tenantId')
  })

  test('maps graded attempt results into the run strip', async ({ client, assert }) => {
    const { user, tenant, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      const { evaluation } = await new CreateEvaluationService().handle(
        input(api.publicId, { agentIds: ['codex', 'claude-code'] }),
        user.id
      )
      const runs = await EvaluationRun.query().where('evaluationId', evaluation.id)
      const passing = runs.find((item) => item.agentId === 'codex')!
      const failing = runs.find((item) => item.agentId === 'claude-code')!
      const format = Evaluation.query().client!.dialect.dateTimeFormat
      const now = DateTime.now().toFormat(format)

      const attempt = async (runId: number, attemptNumber: number, result: object) => {
        await db.table('evaluation_run_attempts').insert({
          evaluation_run_id: runId,
          attempt: attemptNumber,
          status: 'completed',
          tenant_id: tenant.id,
          created_at: now,
        })
        const [{ id }] = await db
          .from('evaluation_run_attempts')
          .where('evaluation_run_id', runId)
          .where('attempt', attemptNumber)
          .select('id')
        await db.table('evaluation_run_results').insert({
          evaluation_run_attempt_id: id,
          outcome: 'completed',
          result: JSON.stringify(result),
          evidence_references: '[]',
          tenant_id: tenant.id,
          created_at: now,
        })
      }

      await attempt(passing.id, 1, { outcome: 'completed', graderStatus: 'pass' })
      await attempt(failing.id, 1, { outcome: 'completed', graderStatus: 'fail' })
      await db.from('evaluations').where('id', evaluation.id).update({ status: 'completed' })
    })

    const response = await client.get('/dashboard/evaluations').loginAs(user)

    response.assertStatus(200)
    const [row] = pagePayload(response.text()).props.evaluations
    assert.sameMembers(row.runs, ['p', 'f'])
    assert.equal(row.tab, 'completed')
    assert.lengthOf(row.agents, 2)
    assert.deepEqual(
      row.agents.map((agent: { name: string }) => agent.name),
      ['Codex', 'Claude Code']
    )
    assert.deepEqual(row.agents[0].tasks, [{ label: 'Core', outcome: 'p' }])
    assert.equal(row.agents[0].passed, 1)
    assert.equal(row.agents[1].passed, 0)
  })

  test('scopes the list to the current tenant', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    const other = await createTenantWithUser('other@acme.com')

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await new CreateEvaluationService().handle(input(api.publicId), user.id)
    })
    await other.run(async () => {
      const api = await Api.create({ name: 'Other Api', docsUrl: 'https://other.acme.com' })
      await new CreateEvaluationService().handle(input(api.publicId), other.user.id)
    })

    const response = await client.get('/dashboard/evaluations').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.lengthOf(page.props.evaluations, 1)
    assert.deepEqual(
      page.props.apis.map((api: { name: string }) => api.name),
      ['Acme Payments']
    )
  })
})
