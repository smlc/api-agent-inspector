import { EvaluationRunStatusHistorySchema } from '#database/schema'

export default class EvaluationRunStatusHistory extends EvaluationRunStatusHistorySchema {
  static table = 'evaluation_run_status_history'
}
