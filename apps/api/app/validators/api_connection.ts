import vine from '@vinejs/vine'
import { apiConnectionHeaderValueMaxLength } from '@api-agent-inspector/shared'

export const updateApiConnectionValidator = vine.create({
  sandboxUrl: vine.string().trim().minLength(1).maxLength(500),
  connectionHeaders: vine
    .array(
      vine.object({
        name: vine.string().trim().minLength(1).maxLength(100),
        value: vine.string().minLength(1).maxLength(apiConnectionHeaderValueMaxLength),
      })
    )
    .minLength(1)
    .maxLength(20),
})
