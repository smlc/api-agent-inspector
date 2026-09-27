import type { CreateEvaluationRequest } from '@api-agent-inspector/shared'
import CreateEvaluationService from '#services/create_evaluation_service'
import DispatchEvaluationService from '#services/dispatch_evaluation_service'

export default class SubmitEvaluationService {
  async handle(payload: CreateEvaluationRequest, userId: number) {
    const { evaluation, runs } = await new CreateEvaluationService().handle(payload, userId)

    try {
      await new DispatchEvaluationService().handle(evaluation, runs)
    } catch (error) {
      return { evaluation, runs, dispatchError: error as Error }
    }

    return { evaluation, runs, dispatchError: null }
  }
}
