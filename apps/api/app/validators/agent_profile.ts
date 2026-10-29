import { agentModelProviderIds, evaluationAgentIds } from '@api-agent-inspector/shared'
import vine from '@vinejs/vine'

const profileFields = {
  name: vine.string().trim().minLength(2).maxLength(120),
  agentId: vine.enum(evaluationAgentIds),
  provider: vine.enum(agentModelProviderIds),
  model: vine.string().trim().minLength(1).maxLength(120),
  reasoningEffort: vine.string().trim().minLength(1).maxLength(20),
  isDefault: vine.boolean(),
}

export const createAgentProfileValidator = vine.create({
  ...profileFields,
  apiKey: vine.string().trim().minLength(1).maxLength(1000),
})

export const updateAgentProfileValidator = vine.create({
  ...profileFields,
  apiKey: vine.string().trim().minLength(1).maxLength(1000).optional(),
})

export const testAgentProfileConnectionValidator = vine.create({
  agentId: vine.enum(evaluationAgentIds),
  provider: vine.enum(agentModelProviderIds),
  apiKey: vine.string().trim().minLength(1).maxLength(1000),
})
