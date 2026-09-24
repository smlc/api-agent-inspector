import { EvaluationSchema } from '#database/schema'
import { beforeCreate } from '@adonisjs/lucid/orm'
import { nanoid } from 'nanoid'
import { compose } from '@adonisjs/core/helpers'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class Evaluation extends compose(EvaluationSchema, withTenantScope()) {
  @beforeCreate()
  static assignPublicId(evaluation: Evaluation) {
    evaluation.publicId ??= `eval_${nanoid(15)}`
  }
}
