import {
  evaluationAgentIds,
  evaluationAreaIds,
  evaluationAuthMethods,
  webhookTriggers,
} from '@api-agent-inspector/shared'
import vine from '@vinejs/vine'

export const createEvaluationValidator = vine.create({
  apiId: vine.string().trim().minLength(1).maxLength(30),
  agentIds: vine.array(vine.enum(evaluationAgentIds)).minLength(1),
  areaIds: vine.array(vine.enum(evaluationAreaIds)).minLength(1),
  apiVersion: vine.string().trim().minLength(1).maxLength(80),
  sdk: vine.object({
    name: vine.string().trim().minLength(1).maxLength(160),
    version: vine.string().trim().minLength(1).maxLength(80),
  }),
  authentication: vine.object({
    method: vine.enum(evaluationAuthMethods),
  }),
  sandbox: vine.object({
    url: vine.string().trim().url().maxLength(500),
  }),
  webhook: vine
    .object({
      event: vine.string().trim().minLength(1).maxLength(120),
      trigger: vine.enum(webhookTriggers),
    })
    .optional()
    .requiredWhen(
      (field) => Array.isArray(field.data.areaIds) && field.data.areaIds.includes('webhooks')
    ),
  scenario: vine.string().trim().maxLength(2000).optional(),
})
