import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import User from '#models/user'
import Api from '#models/api'
import EvaluationOutbox from '#models/evaluation_outbox'
import EvaluationRun from '#models/evaluation_run'
import CreateEvaluationService from '#services/create_evaluation_service'

test.group('CreateEvaluationService', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('expands the selected matrix and creates outbox messages', async ({ assert }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })
    const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })

    const { evaluation, runs } = await new CreateEvaluationService().handle(
      {
        apiId: api.publicId,
        agentIds: ['codex', 'claude-code'],
        areaIds: ['core'],
        apiVersion: '2026-08',
        sdk: { name: '@acme/payments', version: '4.2.0' },
        authentication: { method: 'bearer_token' },
        sandbox: { url: 'https://sandbox.acme.com' },
      },
      user.id
    )

    assert.equal(evaluation.status, 'queued')
    assert.equal(evaluation.runCount, 2)
    assert.lengthOf(runs, 2)

    const persistedRuns = await EvaluationRun.query().orderBy('id', 'asc')
    const outboxMessages = await EvaluationOutbox.query().orderBy('id', 'asc')

    assert.deepEqual(
      persistedRuns.map((run) => `${run.agentId}:${run.taskKey}`),
      ['codex:core.create-resource', 'claude-code:core.create-resource']
    )
    const payload =
      typeof outboxMessages[0].payload === 'string'
        ? JSON.parse(outboxMessages[0].payload)
        : outboxMessages[0].payload

    assert.deepEqual(payload, {
      evaluationId: evaluation.publicId,
      runId: persistedRuns[0].publicId,
      attempt: 1,
    })
  })

  test('rolls back the whole evaluation when a run cannot be inserted', async ({ assert, db }) => {
    const user = await User.create({ email: 'jane@acme.com', password: 'supersecret' })
    const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    let failed = false

    try {
      await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex', 'codex'],
          areaIds: ['core'],
          apiVersion: '2026-08',
          sdk: { name: '@acme/payments', version: '4.2.0' },
          authentication: { method: 'bearer_token' },
          sandbox: { url: 'https://sandbox.acme.com' },
        },
        user.id
      )
    } catch {
      failed = true
    }

    assert.isTrue(failed)
    await db.assertCount('evaluations', 0)
    await db.assertCount('evaluation_runs', 0)
    await db.assertCount('evaluation_status_history', 0)
    await db.assertCount('evaluation_outbox', 0)
  })
})
