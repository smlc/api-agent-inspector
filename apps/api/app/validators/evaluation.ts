import {
  evaluationAgentIds,
  evaluationAreaIds,
  evaluationAuthMethods,
  webhookTriggers,
} from '@api-agent-inspector/shared'
import vine from '@vinejs/vine'

const nonMutableRefPattern = /^(?!head$|latest$|main$|master$)/i
const nonSecretLikePattern =
  /^(?!.*api[_-]?key)(?!.*credential)(?!.*password)(?!.*secret)(?!.*token)/is
const sha256DigestPattern = /^sha256:[a-f0-9]{64}$/i

const immutableVersionPin = vine.object({
  displayValue: vine.string().trim().minLength(1).maxLength(200).regex(nonSecretLikePattern),
  immutableRef: vine
    .string()
    .trim()
    .minLength(1)
    .maxLength(500)
    .regex(nonMutableRefPattern)
    .regex(nonSecretLikePattern),
  digest: vine.string().trim().maxLength(80).regex(sha256DigestPattern).optional(),
  source: vine.string().trim().minLength(1).maxLength(200).regex(nonSecretLikePattern),
  owner: vine.string().trim().minLength(1).maxLength(200).regex(nonSecretLikePattern),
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
  agentProfileIds: vine
    .array(vine.string().trim().minLength(1).maxLength(30))
    .minLength(1)
    .optional(),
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
