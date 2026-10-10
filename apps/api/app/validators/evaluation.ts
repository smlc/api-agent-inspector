import {
  evaluationAgentIds,
  evaluationAreaIds,
  evaluationAuthMethods,
  webhookTriggers,
} from '@api-agent-inspector/shared'
import vine from '@vinejs/vine'

const immutableVersionPin = vine.object({
  displayValue: vine.string().trim().minLength(1).maxLength(200),
  immutableRef: vine.string().trim().minLength(1).maxLength(500),
  digest: vine.string().trim().maxLength(80).optional(),
  source: vine.string().trim().minLength(1).maxLength(200),
  owner: vine.string().trim().minLength(1).maxLength(200),
})

const sharedPins = vine.object({
  api: immutableVersionPin,
  documentation: immutableVersionPin,
  sdk: vine.object({
    packageName: vine.string().trim().minLength(1).maxLength(160),
    version: immutableVersionPin,
  }),
  execution: vine.object({
    runtime: immutableVersionPin,
    timeoutMs: vine.number().positive(),
    resourceLimits: vine.object({
      cpuCores: vine.number().positive(),
      memoryMb: vine.number().positive(),
      diskMb: vine.number().positive(),
    }),
    networkPolicy: vine.object({
      allowInternet: vine.boolean(),
      allowedHosts: vine.array(vine.string().trim().minLength(1).maxLength(255)),
    }),
  }),
})

export const createEvaluationValidator = vine.create({
  apiId: vine.string().trim().minLength(1).maxLength(30),
  agentIds: vine.array(vine.enum(evaluationAgentIds)).minLength(1),
  areaIds: vine.array(vine.enum(evaluationAreaIds)).minLength(1),
  shared: sharedPins,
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
