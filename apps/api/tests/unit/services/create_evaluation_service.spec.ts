import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Api from '#models/api'
import EvaluationOutbox from '#models/evaluation_outbox'
import EvaluationRun from '#models/evaluation_run'
import CreateEvaluationService from '#services/create_evaluation_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'

test.group('CreateEvaluationService', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('expands the selected matrix and creates outbox messages', async ({ assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })

      const { evaluation, runs } = await new CreateEvaluationService(() => true).handle(
        {
          apiId: api.publicId,
          agentIds: ['codex', 'claude-code'],
          areaIds: ['core'],
          shared: validSharedPins,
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
        persistedRuns.map((evaluationRun) => `${evaluationRun.agentId}:${evaluationRun.taskKey}`),
        ['codex:core.create-resource', 'claude-code:core.create-resource']
      )
      const payload =
        typeof outboxMessages[0].payload === 'string'
          ? JSON.parse(outboxMessages[0].payload)
          : outboxMessages[0].payload

      assert.deepEqual(payload, {
        evaluationId: evaluation.publicId,
        runId: persistedRuns[0].publicId,
        runInternalId: persistedRuns[0].id,
        tenantId: user.tenantId,
        attempt: 1,
      })
      assert.equal(persistedRuns[0].tenantId, user.tenantId)
      assert.equal(outboxMessages[0].tenantId, user.tenantId)
    })
  })

  test('rejects a harness that is not runnable before writing any rows', async ({ assert, db }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )

    await assert.rejects(
      () =>
        run(() =>
          new CreateEvaluationService().handle(
            {
              apiId: api.publicId,
              agentIds: ['codex', 'claude-code'],
              areaIds: ['core'],
              shared: validSharedPins,
              authentication: { method: 'bearer_token' },
              sandbox: { url: 'https://sandbox.acme.com' },
            },
            user.id
          )
        ),
      /Agent harness is not available for evaluation: claude-code/
    )
    await db.assertCount('evaluations', 0)
    await db.assertCount('evaluation_runs', 0)
  })

  test('rolls back the whole evaluation when a run cannot be inserted', async ({ assert, db }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    let failed = false

    try {
      await run(() =>
        new CreateEvaluationService().handle(
          {
            apiId: api.publicId,
            agentIds: ['codex', 'codex'],
            areaIds: ['core'],
            shared: validSharedPins,
            authentication: { method: 'bearer_token' },
            sandbox: { url: 'https://sandbox.acme.com' },
          },
          user.id
        )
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
