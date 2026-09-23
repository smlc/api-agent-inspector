import { EvaluationOutboxSchema } from '#database/schema'

export default class EvaluationOutbox extends EvaluationOutboxSchema {
  static table = 'evaluation_outbox'
}
