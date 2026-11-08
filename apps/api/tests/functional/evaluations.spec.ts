import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import config from '@adonisjs/core/services/config'
import Tokens from 'csrf'
import Api from '#models/api'
import ApiConnection from '#models/api_connection'
import Evaluation from '#models/evaluation'
import EvaluationOutbox from '#models/evaluation_outbox'
import EvaluationRun from '#models/evaluation_run'
import EvaluationRunStatusHistory from '#models/evaluation_run_status_history'
import EvaluationStatusHistory from '#models/evaluation_status_history'
import ApiConnectionService from '#services/api_connection_service'
import CreateEvaluationService from '#services/create_evaluation_service'
import DispatchEvaluationService from '#services/dispatch_evaluation_service'
import TransitionEvaluationRunStatusService from '#services/transition_evaluation_run_status_service'
import TransitionEvaluationStatusService from '#services/transition_evaluation_status_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'
import { validSharedPins } from '#tests/helpers/evaluation_payload'
import { fakeDispatchWorker } from '#tests/helpers/fake_dispatch_worker'
import { captureLogEntries } from '#tests/helpers/log_capture'
import { connectApi } from '#tests/helpers/api_connection'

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

  test('explains why a saved http connection cannot be used on the setup page', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    await run(async () => {
      const connection = await ApiConnection.query().firstOrFail()
      connection.sandboxUrl = 'http://sandbox.acme.com'
      await connection.save()
    })

    const response = await client.get('/dashboard/evaluations/new').loginAs(user)

    response.assertStatus(200)
    const page = pagePayload(response.text())
    assert.isNull(page.props.connection)
    assert.equal(
      page.props.connectionIssue,
      'Save this API connection again using an https sandbox URL'
    )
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
    await run(() => connectApi(api))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/dashboard/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .form({
        _csrf: tokens.create(csrfSecret),
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core', 'webhooks'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
        webhook: { event: 'payment.succeeded', trigger: 'sandbox_transaction' },
        scenario: 'Build a checkout flow',
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertHeader('location', '/dashboard/overview')
    response.assertFlashMessage('success', 'Evaluation queued')
    await db.assertCount('evaluations', 1)
    await db.assertCount('evaluation_runs', 2)
    await db.assertCount('evaluation_status_history', 1)
    await db.assertCount('evaluation_run_status_history', 2)
    await db.assertCount('evaluation_outbox', 2)

    await run(async () => {
      const evaluation = await Evaluation.query().firstOrFail()
      assert.equal(evaluation.status, 'queued')
      assert.equal(evaluation.runCount, 2)
      assert.equal(evaluation.createdByUserId, user.id)
      assert.equal(evaluation.tenantId, user.tenantId)

      const runs = await EvaluationRun.query().orderBy('id', 'asc')
      assert.deepEqual(
        runs.map((evaluationRun) => `${evaluationRun.agentId}:${evaluationRun.taskKey}`),
        ['codex:core.create-resource', 'codex:webhooks.handle-event']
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

  test('refuses an evaluation for an API without a saved connection', async ({ client, db }) => {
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage('error', 'Connect this API before starting an evaluation')
    await db.assertCount('evaluations', 0)
    await db.assertCount('evaluation_runs', 0)
  })

  test('refuses an evaluation when the saved connection uses http', async ({ client, db }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    await run(async () => {
      const connection = await ApiConnection.query().firstOrFail()
      connection.sandboxUrl = 'http://sandbox.acme.com'
      await connection.save()
    })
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage(
      'error',
      'Save this API connection again using an https sandbox URL'
    )
    await db.assertCount('evaluations', 0)
    await db.assertCount('evaluation_runs', 0)
  })

  test('refuses an evaluation over the JSON API once the connection is revoked', async ({
    client,
    db,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    await run(() => new ApiConnectionService().revoke(api.publicId))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(422)
    response.assertBodyContains({
      errors: [{ field: 'apiId', message: 'Connect this API before starting an evaluation' }],
    })
    await db.assertCount('evaluations', 0)
    await db.assertCount('evaluation_runs', 0)
  })

  test('takes the sandbox URL from the connection, not the request', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
        sandbox: { url: 'https://attacker.example.test' },
      })
      .loginAs(user)

    response.assertStatus(202)
    const evaluation = await run(() => Evaluation.query().firstOrFail())
    const snapshot =
      typeof evaluation.configurationSnapshot === 'string'
        ? JSON.parse(evaluation.configurationSnapshot)
        : evaluation.configurationSnapshot
    assert.equal(snapshot.sandbox.url, 'https://sandbox.acme.com')
    assert.equal(evaluation.apiConnectionRef, `apiconn:${api.publicId}:v1`)
    assert.notInclude(JSON.stringify(snapshot), 'attacker.example.test')
  })

  test('rejects a webhook area without webhook configuration', async ({ client, db }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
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
    await run(() => connectApi(api))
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(422)
    response.assertBodyContains({
      errors: [{ field: 'webhook' }],
    })
    await db.assertCount('evaluations', 0)
  })

  test('rejects shared pins that fail the shared contract rules', async ({ client, db }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: {
          ...validSharedPins,
          api: { ...validSharedPins.api, immutableRef: 'latest' },
          documentation: { ...validSharedPins.documentation, digest: 'sha256:not-a-digest' },
        },
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(422)
    response.assertBodyContains({
      errors: [{ field: 'shared.api.immutableRef' }, { field: 'shared.documentation.digest' }],
    })
    await db.assertCount('evaluations', 0)
  })

  test('accepts a single agent and area from a urlencoded form', async ({ client, db, assert }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(302)
    await db.assertCount('evaluations', 1)
    await db.assertCount('evaluation_runs', 1)

    const runRecord = await run(() => EvaluationRun.query().firstOrFail())
    assert.equal(runRecord.agentId, 'codex')
    assert.equal(runRecord.taskKey, 'core.create-resource')
  })

  test('persists the resolved snapshot with non-secret provisioning metadata', async ({
    client,
    db,
    assert,
  }) => {
    const forbiddenKeys = /^(accessToken|apiKey|api_key|password|refreshToken|secret|token|value)$/i
    const collectKeys = (value: unknown, keys: Set<string> = new Set()): Set<string> => {
      if (Array.isArray(value)) {
        value.forEach((entry) => collectKeys(entry, keys))
      } else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          keys.add(key)
          collectKeys(child, keys)
        }
      }
      return keys
    }

    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(302)
    await db.assertCount('evaluations', 1)

    const evaluation = await run(() => Evaluation.query().firstOrFail())
    const stored = evaluation.configurationSnapshot
    const snapshot = typeof stored === 'string' ? JSON.parse(stored) : stored

    assert.equal(snapshot.shared.api.displayValue, '2026-08')
    assert.equal(snapshot.shared.sdk.packageName, '@acme/payments')
    assert.equal(snapshot.shared.execution.runtime.displayValue, 'go1.24')
    assert.lengthOf(snapshot.tasks, 1)
    assert.equal(snapshot.tasks[0].key, 'core.create-resource')
    assert.equal(snapshot.tasks[0].definition.displayValue, 'core.create-resource-v1')
    assert.deepEqual(snapshot.apiConnection, {
      credentialRef: `apiconn:${api.publicId}:v1`,
      version: 1,
    })
    assert.equal(snapshot.sandbox.url, 'https://sandbox.acme.com')
    assert.lengthOf(snapshot.credentialProvisioning, 1)
    assert.equal(snapshot.credentialProvisioning[0].scope.evaluationId, evaluation.publicId)
    assert.equal(snapshot.credentialProvisioning[0].source, 'api_connection')
    assert.equal(snapshot.credentialProvisioning[0].credentialRef, `apiconn:${api.publicId}:v1`)
    assert.notProperty(snapshot.credentialProvisioning[0].lifetime, 'expiresAt')
    assert.deepEqual(snapshot.credentialProvisioning[0].injection, {
      kind: 'outbound_header',
      host: 'sandbox.acme.com',
      header: 'authorization',
    })

    const runRecord = await run(() => EvaluationRun.query().firstOrFail())
    assert.equal(snapshot.credentialProvisioning[0].scope.runId, runRecord.publicId)

    const keys = [...collectKeys(snapshot)]
    assert.deepEqual(
      keys.filter((key) => forbiddenKeys.test(key)),
      []
    )
  })

  test('records duration when evaluation and run statuses change', async ({ assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)
      const { evaluation, runs } = await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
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

test.group('Dispatch evaluation to the dispatch worker', (group) => {
  group.each.setup(() => testUtils.db().migrate())
  group.each.setup(() => fakeDispatchWorker.reset())

  const createApi = async (run: <T>(callback: () => T) => T) => {
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    return api
  }

  test('rejects an agent harness that is not available without a profile', async ({
    client,
    db,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await run(() =>
      Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
    )
    await run(() => connectApi(api))
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['claude-code'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(422)
    response.assertBodyContains({
      errors: [{ field: 'agentIds' }],
    })
    await db.assertCount('evaluations', 0)
  })

  test('sends the created evaluation to the dispatch worker over the JSON API', async ({
    client,
    db,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await createApi(run)
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core', 'sdk'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(202)
    await db.assertCount('evaluations', 1)
    await db.assertCount('evaluation_runs', 2)

    assert.equal(fakeDispatchWorker.requests.length, 1)
    const received = fakeDispatchWorker.requests[0]
    assert.equal(received.method, 'POST')
    assert.equal(received.url, '/internal/dispatch')
    assert.equal(received.authorization, `Bearer ${config.get('dispatch.serviceToken')}`)

    await run(async () => {
      const evaluation = await Evaluation.query().firstOrFail()
      const evaluationRuns = await EvaluationRun.query().orderBy('id', 'asc')

      assert.equal(received.body.evaluationId, evaluation.publicId)
      assert.equal(received.body.tenantId, evaluation.tenantId)
      assert.deepEqual(
        received.body.runs,
        evaluationRuns.map((evaluationRun) => ({
          runId: evaluationRun.publicId,
          runInternalId: evaluationRun.id,
          attempt: 1,
        }))
      )

      const outbox = await EvaluationOutbox.query()
      assert.lengthOf(outbox, 2)
      for (const row of outbox) {
        assert.isNotNull(row.publishedAt)
      }
    })
  })

  test('sends the created evaluation to the dispatch worker from the dashboard form', async ({
    client,
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const api = await createApi(run)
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage('success', 'Evaluation queued')
    assert.equal(fakeDispatchWorker.requests.length, 1)
    assert.equal(fakeDispatchWorker.requests[0].url, '/internal/dispatch')
  })

  test('logs the dispatch steps under the evaluation public id', async ({ client, assert }) => {
    const { user, run } = await createTenantWithUser()
    const api = await createApi(run)
    const csrfSecret = tokens.secretSync()
    const logs = captureLogEntries()

    try {
      const response = await client
        .post('/api/v1/evaluations')
        .redirects(0)
        .withSession({ 'csrf-secret': csrfSecret })
        .header('x-csrf-token', tokens.create(csrfSecret))
        .json({
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core', 'sdk'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        })
        .loginAs(user)

      response.assertStatus(202)
    } finally {
      logs.restore()
    }

    await run(async () => {
      const evaluation = await Evaluation.query().firstOrFail()
      const steps = logs.entries.filter(
        (entry) => entry.fields.evaluationId === evaluation.publicId
      )

      assert.deepEqual(
        steps.map((entry) => entry.msg),
        ['evaluation.created', 'evaluation.dispatch.requested', 'evaluation.dispatch.accepted']
      )
      assert.deepEqual(
        steps.map((entry) => entry.fields.runCount),
        [2, 2, 2]
      )
    })
  })

  test('logs a rejected dispatch under the evaluation public id', async ({ client, assert }) => {
    fakeDispatchWorker.statusCode = 503
    const { user, run } = await createTenantWithUser()
    const api = await createApi(run)
    const csrfSecret = tokens.secretSync()
    const logs = captureLogEntries()

    try {
      const response = await client
        .post('/api/v1/evaluations')
        .redirects(0)
        .withSession({ 'csrf-secret': csrfSecret })
        .header('x-csrf-token', tokens.create(csrfSecret))
        .json({
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        })
        .loginAs(user)

      response.assertStatus(502)
    } finally {
      logs.restore()
    }

    await run(async () => {
      const evaluation = await Evaluation.query().firstOrFail()
      const steps = logs.entries.filter(
        (entry) => entry.fields.evaluationId === evaluation.publicId
      )

      assert.deepEqual(
        steps.map((entry) => entry.msg),
        ['evaluation.created', 'evaluation.dispatch.requested', 'evaluation.dispatch.failed']
      )
      assert.equal(steps[2].level, 'error')
      assert.equal(steps[2].fields.status, 503)
    })
  })

  test('returns 502 when the dispatch worker rejects the request', async ({
    client,
    db,
    assert,
  }) => {
    fakeDispatchWorker.statusCode = 503
    const { user, run } = await createTenantWithUser()
    const api = await createApi(run)
    const csrfSecret = tokens.secretSync()

    const response = await client
      .post('/api/v1/evaluations')
      .redirects(0)
      .withSession({ 'csrf-secret': csrfSecret })
      .header('x-csrf-token', tokens.create(csrfSecret))
      .json({
        apiId: api.publicId,
        agentIds: ['codex'],
        areaIds: ['core'],
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(502)
    await db.assertCount('evaluations', 1)
    await db.assertCount('evaluation_runs', 1)
    assert.equal(fakeDispatchWorker.requests.length, 1)

    await run(async () => {
      const outbox = await EvaluationOutbox.query()
      assert.lengthOf(outbox, 1)
      assert.isNull(outbox[0].publishedAt)
    })
  })

  test('flashes an error when the dispatch worker rejects a dashboard submission', async ({
    client,
    db,
    assert,
  }) => {
    fakeDispatchWorker.statusCode = 500
    const { user, run } = await createTenantWithUser()
    const api = await createApi(run)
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
        shared: validSharedPins,
        authentication: { method: 'bearer_token' },
      })
      .loginAs(user)

    response.assertStatus(302)
    response.assertFlashMessage(
      'error',
      'Evaluation queued, but the dispatch worker could not be reached. It can be redispatched later.'
    )
    await db.assertCount('evaluations', 1)
    assert.equal(fakeDispatchWorker.requests.length, 1)
  })

  test('marks outbox rows published only for the dispatched evaluation', async ({ assert }) => {
    const { user, run } = await createTenantWithUser()

    await run(async () => {
      const api = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      await connectApi(api)

      const first = await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['core'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        },
        user.id
      )
      const second = await new CreateEvaluationService().handle(
        {
          apiId: api.publicId,
          agentIds: ['codex'],
          areaIds: ['sdk'],
          shared: validSharedPins,
          authentication: { method: 'bearer_token' },
        },
        user.id
      )

      await new DispatchEvaluationService().handle(first.evaluation, first.runs)

      const publishedOutbox = await EvaluationOutbox.query().where(
        'evaluationId',
        first.evaluation.id
      )
      assert.lengthOf(publishedOutbox, 1)
      assert.isNotNull(publishedOutbox[0].publishedAt)

      const unpublishedOutbox = await EvaluationOutbox.query().where(
        'evaluationId',
        second.evaluation.id
      )
      assert.lengthOf(unpublishedOutbox, 1)
      assert.isNull(unpublishedOutbox[0].publishedAt)
    })
  })
})
