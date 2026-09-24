import { EvaluationRunSchema } from '#database/schema'
import { beforeCreate } from '@adonisjs/lucid/orm'
import { nanoid } from 'nanoid'
import { compose } from '@adonisjs/core/helpers'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class EvaluationRun extends compose(EvaluationRunSchema, withTenantScope()) {
  @beforeCreate()
  static assignPublicId(run: EvaluationRun) {
    run.publicId ??= `run_${nanoid(15)}`
  }
}
