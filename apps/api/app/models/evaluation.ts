import { EvaluationSchema } from '#database/schema'
import { beforeCreate } from '@adonisjs/lucid/orm'
import { nanoid } from 'nanoid'

export default class Evaluation extends EvaluationSchema {
  @beforeCreate()
  static assignPublicId(evaluation: Evaluation) {
    evaluation.publicId ??= `eval_${nanoid(15)}`
  }
}
