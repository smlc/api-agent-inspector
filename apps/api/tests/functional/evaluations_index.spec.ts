import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import type { CreateEvaluationRequest } from '@api-agent-inspector/shared'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRun from '#models/evaluation_run'
import CreateEvaluationService from '#services/create_evaluation_service'
import type { EvaluationListRow } from '#services/list_evaluations_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { connectApi } from '#tests/helpers/api_connection'

type EvaluationsPage = {
  props: {
    apis: { id: string; name: string }[]
    evaluations: EvaluationListRow[]
  }
}

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) {
    throw new Error('Inertia page payload not found in response')
  }
  return JSON.parse(match[1]) as EvaluationsPage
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
    ...overrides,
  }
}

test.group('Evaluations index', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('lists evaluations with public ids and queued run strips', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)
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
    assert.deepEqual(row.runs, ['queued'])
    assert.isNull(row.agents)
    assert.match(row.apiId, /^api_/)
    assert.deepEqual(page.props.apis, [{ id: row.apiId, name: 'Acme Payments' }])
    assert.notProperty(row, 'evaluationId')
    assert.notProperty(row, 'tenantId')
  })

  test('maps graded attempt results into the run strip and agent detail', async ({
    client,
    assert,
  }) => {
    const { user, tenant, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)
      const { evaluation } = await new CreateEvaluationService(() => true).handle(
        input(api.publicId, { agentIds: ['codex', 'claude-code'], areaIds: ['core', 'sdk'] }),
        user.id
      )
      const runs = await EvaluationRun.query().where('evaluationId', evaluation.id)
      const format = Evaluation.query().client!.dialect.dateTimeFormat
      const now = DateTime.now().toFormat(format)

      const recordAttempt = async (
        runId: number,
        outcome: string,
        result: Record<string, unknown>
      ) => {
        await db.table('evaluation_run_attempts').insert({
          evaluation_run_id: runId,
          attempt: 1,
          status: outcome,
          tenant_id: tenant.id,
          created_at: now,
        })
        const [{ id }] = await db
          .from('evaluation_run_attempts')
          .where('evaluation_run_id', runId)
          .where('attempt', 1)
          .select('id')
        await db.table('evaluation_run_results').insert({
          evaluation_run_attempt_id: id,
          outcome,
          result: JSON.stringify({ outcome, ...result }),
          evidence_references: '[]',
          tenant_id: tenant.id,
          created_at: now,
        })
      }

      const runFor = (agentId: string, taskKey: string) =>
        runs.find((item) => item.agentId === agentId && item.taskKey.startsWith(taskKey))!

      await recordAttempt(runFor('codex', 'core').id, 'completed', { graderStatus: 'pass' })
      await recordAttempt(runFor('codex', 'sdk').id, 'failed', { graderStatus: 'partial' })
      await recordAttempt(runFor('claude-code', 'core').id, 'failed', { graderStatus: 'fail' })
      await recordAttempt(runFor('claude-code', 'sdk').id, 'timed_out', {
        reason: 'agent exceeded timeout',
      })
      await db.from('evaluations').where('id', evaluation.id).update({ status: 'completed' })
    })

    const response = await client.get('/dashboard/evaluations').loginAs(user)

    response.assertStatus(200)
    const [row] = pagePayload(response.text()).props.evaluations
    assert.sameMembers(row.runs, ['passed', 'partial', 'failed', 'failed'])
    assert.equal(row.tab, 'completed')
    assert.lengthOf(row.agents!, 2)

    const codex = row.agents!.find((agent) => agent.name === 'Codex')!
    const claude = row.agents!.find((agent) => agent.name === 'Claude Code')!
    assert.deepEqual(codex.tasks, [
      { label: 'Core', outcome: 'passed' },
      { label: 'SDK', outcome: 'partial' },
    ])
    assert.equal(codex.completed, 1)
    assert.deepEqual(claude.tasks, [
      { label: 'Core', outcome: 'failed' },
      { label: 'SDK', outcome: 'failed' },
    ])
    assert.equal(claude.completed, 0)
  })

  test('maps ungraded completed attempts to a neutral execution outcome', async ({
    client,
    assert,
  }) => {
    const { user, tenant, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)
      const { evaluation } = await new CreateEvaluationService(() => true).handle(
        input(api.publicId, { agentIds: ['codex'], areaIds: ['core', 'sdk'] }),
        user.id
      )
      const runs = await EvaluationRun.query().where('evaluationId', evaluation.id)
      const format = Evaluation.query().client!.dialect.dateTimeFormat
      const now = DateTime.now().toFormat(format)

      const recordAttempt = async (
        runId: number,
        outcome: string,
        result: Record<string, unknown>
      ) => {
        await db.table('evaluation_run_attempts').insert({
          evaluation_run_id: runId,
          attempt: 1,
          status: outcome,
          tenant_id: tenant.id,
          created_at: now,
        })
        const [{ id }] = await db
          .from('evaluation_run_attempts')
          .where('evaluation_run_id', runId)
          .where('attempt', 1)
          .select('id')
        await db.table('evaluation_run_results').insert({
          evaluation_run_attempt_id: id,
          outcome,
          result: JSON.stringify({ outcome, ...result }),
          evidence_references: '[]',
          tenant_id: tenant.id,
          created_at: now,
        })
      }

      const coreRun = runs.find((item) => item.taskKey.startsWith('core'))!
      const sdkRun = runs.find((item) => item.taskKey.startsWith('sdk'))!
      await recordAttempt(coreRun.id, 'completed', {
        reason: null,
        failureCategory: null,
        graderId: null,
        graderStatus: null,
        graderExplanation: null,
      })
      await recordAttempt(sdkRun.id, 'failed', { reason: 'agent_run_failed' })
      await db.from('evaluations').where('id', evaluation.id).update({ status: 'completed' })
    })

    const response = await client.get('/dashboard/evaluations').loginAs(user)

    response.assertStatus(200)
    const [row] = pagePayload(response.text()).props.evaluations
    assert.sameMembers(row.runs, ['completed', 'failed'])
    assert.lengthOf(row.agents!, 1)
    const agent = row.agents![0]
    assert.deepEqual(agent.tasks, [
      { label: 'Core', outcome: 'completed' },
      { label: 'SDK', outcome: 'failed' },
    ])
    assert.equal(agent.completed, 1)
  })

  test('scopes the list to the current tenant', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    const other = await createTenantWithUser('other@acme.com')

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)
      await new CreateEvaluationService().handle(input(api.publicId), user.id)
    })
    await other.run(async () => {
      const api = await Api.create({ name: 'Other Api', docsUrl: 'https://other.acme.com' })
      await connectApi(api)
      await new CreateEvaluationService().handle(input(api.publicId), other.user.id)
    })

    const response = await client.get('/dashboard/evaluations').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.lengthOf(page.props.evaluations, 1)
    assert.deepEqual(
      page.props.apis.map((api) => api.name),
      ['Acme Payments']
    )
  })
})
