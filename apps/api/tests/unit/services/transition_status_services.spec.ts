import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Api from '#models/api'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import CreateEvaluationService from '#services/create_evaluation_service'
import TransitionEvaluationRunStatusService from '#services/transition_evaluation_run_status_service'
import TransitionEvaluationStatusService from '#services/transition_evaluation_status_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { connectApi } from '#tests/helpers/api_connection'

async function createEvaluation() {
  const { user, run } = await createTenantWithUser()

  const { evaluation, runs } = await run(async () => {
    const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    await connectApi(api)

    return new CreateEvaluationService().handle(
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

  return { evaluation, runs, run }
}

test.group('TransitionEvaluationStatusService', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('closes the current period and starts the next period', async ({ assert }) => {
    const { evaluation, run } = await createEvaluation()

    await run(async () => {
      await new TransitionEvaluationStatusService().handle(evaluation, 'provisioning')

      const periods = await EvaluationStatusHistory.query()
        .where('evaluationId', evaluation.id)
        .orderBy('createdAt', 'asc')

      assert.equal(evaluation.status, 'provisioning')
      assert.lengthOf(periods, 2)
      assert.equal(periods[0].status, 'queued')
      assert.isNotNull(periods[0].endedAt)
      assert.isNotNull(periods[0].durationMs)
      assert.equal(periods[1].status, 'provisioning')
      assert.isNull(periods[1].endedAt)
      assert.isNull(periods[1].durationMs)
    })
  })

  test('does not create a duplicate period for a repeated status event', async ({ assert }) => {
    const { evaluation, run } = await createEvaluation()

    await run(async () => {
      const service = new TransitionEvaluationStatusService()

      const firstPeriod = await service.handle(evaluation, 'provisioning')
      const repeatedPeriod = await service.handle(evaluation, 'provisioning')
      const periods = await EvaluationStatusHistory.query()
        .where('evaluationId', evaluation.id)
        .orderBy('createdAt', 'asc')

      assert.equal(firstPeriod.id, repeatedPeriod.id)
      assert.lengthOf(periods, 2)
    })
  })

  test('repairs a missing open period without failing', async ({ assert }) => {
    const { evaluation, run } = await createEvaluation()

    await run(async () => {
      await EvaluationStatusHistory.query().where('evaluationId', evaluation.id).delete()

      await new TransitionEvaluationStatusService().handle(evaluation, 'provisioning')

      const periods = await EvaluationStatusHistory.query().where('evaluationId', evaluation.id)
      assert.lengthOf(periods, 1)
      assert.equal(periods[0].status, 'provisioning')
      assert.isNull(periods[0].endedAt)
    })
  })
})

test.group('TransitionEvaluationRunStatusService', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('tracks run duration across status transitions', async ({ assert }) => {
    const { runs, run } = await createEvaluation()

    await run(async () => {
      const evaluationRun = runs[0]
      const service = new TransitionEvaluationRunStatusService()

      await service.handle(evaluationRun, 'claimed')
      await service.handle(evaluationRun, 'running')

      const periods = await EvaluationRunStatusHistory.query()
        .where('evaluationRunId', evaluationRun.id)
        .orderBy('createdAt', 'asc')

      assert.equal(evaluationRun.status, 'running')
      assert.lengthOf(periods, 3)
      assert.isNotNull(periods[0].endedAt)
      assert.isNotNull(periods[0].durationMs)
      assert.equal(periods[2].status, 'running')
      assert.isNull(periods[2].endedAt)
    })
  })

  test('does not create a duplicate run period for a repeated status event', async ({ assert }) => {
    const { runs, run } = await createEvaluation()

    await run(async () => {
      const evaluationRun = runs[0]
      const service = new TransitionEvaluationRunStatusService()

      const firstPeriod = await service.handle(evaluationRun, 'claimed')
      const repeatedPeriod = await service.handle(evaluationRun, 'claimed')
      const periods = await EvaluationRunStatusHistory.query()
        .where('evaluationRunId', evaluationRun.id)
        .orderBy('createdAt', 'asc')

      assert.equal(firstPeriod.id, repeatedPeriod.id)
      assert.lengthOf(periods, 2)
    })
  })
})
