import { EvaluationOutboxSchema } from '#database/schema'
import { compose } from '@adonisjs/core/helpers'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class EvaluationOutbox extends compose(EvaluationOutboxSchema, withTenantScope()) {
  static table = 'evaluation_outbox'
}
