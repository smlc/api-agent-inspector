import { EvaluationRunSchema } from '#database/schema'
import { beforeCreate } from '@adonisjs/lucid/orm'
import { nanoid } from 'nanoid'

export default class EvaluationRun extends EvaluationRunSchema {
  @beforeCreate()
  static assignPublicId(run: EvaluationRun) {
    run.publicId ??= `run_${nanoid(15)}`
  }
}
