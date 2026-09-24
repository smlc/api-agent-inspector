import { EvaluationRunStatusHistorySchema } from '#database/schema'
import { compose } from '@adonisjs/core/helpers'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class EvaluationRunStatusHistory extends compose(
  EvaluationRunStatusHistorySchema,
  withTenantScope()
) {
  static table = 'evaluation_run_status_history'
}
