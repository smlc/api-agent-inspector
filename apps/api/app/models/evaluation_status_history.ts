import { EvaluationStatusHistorySchema } from '#database/schema'

export default class EvaluationStatusHistory extends EvaluationStatusHistorySchema {
  static table = 'evaluation_status_history'
}
