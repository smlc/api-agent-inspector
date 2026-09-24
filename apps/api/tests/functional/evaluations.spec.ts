import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import Tokens from 'csrf'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import EvaluationRun from '#models/evaluation_run'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import CreateEvaluationService from '#services/create_evaluation_service'
import TransitionEvaluationRunStatusService from '#services/transition_evaluation_run_status_service'
import TransitionEvaluationStatusService from '#services/transition_evaluation_status_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'

const tokens = new Tokens()

function pagePayload(html: string) {
  const match = html.match(/<script[^>]*data-page="app"[^>]*>([\s\S]*?)<\/script>/)
  if (!match) {
    throw new Error('Inertia page payload not found in response')
  }
  return JSON.parse(match[1]) as Record<string, any>
}

test.group('Evaluation setup page', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('redirects unauthenticated requests to the login page', async ({ client }) => {
    const response = await client.get('/dashboard/evaluations/new').redirects(0)

    response.assertStatus(302)
    response.assertHeader('location', '/login')
  })

  test('redirects to the overview page when no API exists', async ({ client }) => {
    const { user } = await createTenantWithUser()

    const response = await client.get('/dashboard/evaluations/new').redirects(0).loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/overview')
  })

  test('renders the evaluation setup page with the API context', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    await run(() => Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' }))

    const response = await client.get('/dashboard/evaluations/new').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.component, 'dashboard/evaluations/new')
    assert.equal(page.props.api.name, 'Acme Payments')
    assert.equal(page.props.api.docsUrl, 'https://docs.acme.com')
    assert.isString(page.props.csrfToken)
  })

  test('uses the most recently created API for the setup page', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    await run(async () => {
      await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await Api.create({ name: 'Acme Search', docsUrl: 'https://search.acme.com' })
    })

    const response = await client.get('/dashboard/evaluations/new').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.equal(page.props.api.name, 'Acme Search')
  })
})

test.group('Create evaluation', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('creates one queued run per agent and selected task area', async ({
    client,
    db,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/dashboard/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        apiId: api.publicId,
        agentIds: ['codex', 'claude-code'],
        areaIds: ['core', 'webhooks'],
        apiVersion: '2026-08',
        sdk: { name: '@acme/payments', version: '4.2.0' },
        authentication: { method: 'bearer_token' },
        sandbox: { url: 'https://sandbox.acme.com' },
        webhook: { event: 'payment.succeeded', trigger: 'sandbox_transaction' },
        scenario: 'Build a checkout flow',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/overview')
    response.assertFlashMessage('success', 'Evaluation queued')
    await db.assertCount('evaluations', 1)
    await db.assertCount('evaluation_runs', 4)
    await db.assertCount('evaluation_status_history', 1)
    await db.assertCount('evaluation_run_status_history', 4)
    await db.assertCount('evaluation_outbox', 4)

    await run(async () => {
      const evaluation = await Evaluation.query().firstOrFail()
      assert.equal(evaluation.status, 'queued')
      assert.equal(evaluation.runCount, 4)
      assert.equal(evaluation.createdByUserId, user.id)
      assert.equal(evaluation.tenantId, user.tenantId)

      const runs = await EvaluationRun.query().orderBy('id', 'asc')
      assert.deepEqual(
        runs.map((evaluationRun) => `${evaluationRun.agentId}:${evaluationRun.taskKey}`),
        [
          'codex:core.create-resource',
          'codex:webhooks.handle-event',
          'claude-code:core.create-resource',
          'claude-code:webhooks.handle-event',
        ]
      )

      const evaluationStatus = await EvaluationStatusHistory.query().firstOrFail()
      assert.equal(evaluationStatus.status, 'queued')
      assert.isNull(evaluationStatus.endedAt)
      assert.isNull(evaluationStatus.durationMs)

      const runStatus = await EvaluationRunStatusHistory.query().firstOrFail()
      assert.equal(runStatus.status, 'queued')
      assert.isNull(runStatus.endedAt)
      assert.isNull(runStatus.durationMs)
    })
  })

  test('rejects a webhook area without webhook configuration', async ({ client, db }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/dashboard/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['webhooks'],
        apiVersion: '2026-08',
        sdk: { name: '@acme/payments', version: '4.2.0' },
        authentication: { method: 'bearer_token' },
        sandbox: { url: 'https://sandbox.acme.com' },
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage('inputErrorsBag', {
      webhook: ['The webhook field must be defined'],
    })
    await db.assertCount('evaluations', 0)
  })

  test('rejects a webhook area without webhook configuration over the JSON API', async ({
    client,
    db,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['webhooks'],
        apiVersion: '2026-08',
        sdk: { name: '@acme/payments', version: '4.2.0' },
        authentication: { method: 'bearer_token' },
        sandbox: { url: 'https://sandbox.acme.com' },
      })
      .loginAs(user)

    response.assertStatus(422)
    response.assertBodyContains({
      errors: [{ field: 'webhook' }],
    })
    await db.assertCount('evaluations', 0)
  })

  test('accepts a single agent and area from a urlencoded form', async ({ client, db, assert }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/dashboard/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        apiVersion: '2026-08',
        sdk: { name: '@acme/payments', version: '4.2.0' },
        authentication: { method: 'bearer_token' },
        sandbox: { url: 'https://sandbox.acme.com' },
      })
      .loginAs(user)

    response.assertStatus(302)
    await db.assertCount('evaluations', 1)
    await db.assertCount('evaluation_runs', 1)

    const runRecord = await run(() => EvaluationRun.query().firstOrFail())
    assert.equal(runRecord.agentId, 'codex')
    assert.equal(runRecord.taskKey, 'core.create-resource')
  })

  test('records duration when evaluation and run statuses change', async ({ assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      const { evaluation, runs } = await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          apiVersion: '2026-08',
          sdk: { name: '@acme/payments', version: '4.2.0' },
          authentication: { method: 'bearer_token' },
          sandbox: { url: 'https://sandbox.acme.com' },
        },
        user.id
      )

      await new TransitionEvaluationStatusService().handle(evaluation, 'provisioning')
      await new TransitionEvaluationRunStatusService().handle(runs[0], 'claimed')

      const evaluationPeriods = await EvaluationStatusHistory.query()
        .where('evaluationId', evaluation.id)
        .orderBy('createdAt', 'asc')
      const runPeriods = await EvaluationRunStatusHistory.query()
        .where('evaluationRunId', runs[0].id)
        .orderBy('createdAt', 'asc')

      assert.equal(evaluationPeriods[0].status, 'queued')
      assert.isNotNull(evaluationPeriods[0].endedAt)
      assert.isNotNull(evaluationPeriods[0].durationMs)
      assert.equal(evaluationPeriods[1].status, 'provisioning')
      assert.isNull(evaluationPeriods[1].endedAt)

      assert.equal(runPeriods[0].status, 'queued')
      assert.isNotNull(runPeriods[0].endedAt)
      assert.isNotNull(runPeriods[0].durationMs)
      assert.equal(runPeriods[1].status, 'claimed')
      assert.isNull(runPeriods[1].endedAt)
    })
  })
})
