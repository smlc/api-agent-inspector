import { test } from '@japa/runner'
import testUtils from '@adonisjs/core/services/test_utils'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import Api from '#models/api'
import Evaluation from '#models/evaluation'
import ApiSummaryService from '#services/api_summary_service'
import EvaluationSummaryService from '#services/evaluation_summary_service'
import { createTenantWithUser } from '#tests/helpers/tenancy'

test.group('Overview summary services', (group) => {
  group.each.setup(() => testUtils.db().migrate())

  test('counts the 30-day window inclusively and the prior window exclusively', async ({
    assert,
  }) => {
    const { user, run } = await createTenantWithUser()
    const now = DateTime.local(2026, 10, 22, 12)
    await run(async () => {
      const format = Evaluation.query().client!.dialect.dateTimeFormat
      const payments = await Api.create({ name: 'Acme Payments', docsUrl: 'https://docs.acme.com' })
      const legacy = await Api.create({ name: 'Acme Legacy', docsUrl: 'https://legacy.acme.com' })

      const ages = [
        { apiId: payments.id, days: 30 },
        { apiId: payments.id, days: 29 },
        { apiId: payments.id, days: 60 },
        { apiId: legacy.id, days: 61 },
      ]

      for (const { apiId, days } of ages) {
        const evaluation = await Evaluation.create({
          apiId,
          status: 'queued',
          configurationSnapshot: {},
          runCount: 1,
          createdByUserId: user.id,
        })
        await db
          .from('evaluations')
          .where('id', evaluation.id)
          .update({ created_at: now.minus({ days }).toFormat(format) })
      }
    })

    await run(async () => {
      assert.deepEqual(await new EvaluationSummaryService().handle(now), {
        total: 4,
        apiCount: 2,
        currentPeriod: 2,
        previousPeriod: 1,
        active: 4,
      })
      assert.deepEqual(await new ApiSummaryService().handle(now), {
        total: 2,
        recent: 1,
        stale: 1,
        oldestStaleDays: 61,
      })
    })
  })
})
