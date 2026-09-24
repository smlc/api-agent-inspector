import { EvaluationStatusHistorySchema } from '#database/schema'
import { compose } from '@adonisjs/core/helpers'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class EvaluationStatusHistory extends compose(
  EvaluationStatusHistorySchema,
  withTenantScope()
) {
  static table = 'evaluation_status_history'
}
