import vine from '@vinejs/vine'

export const updateApiConnectionValidator = vine.create({
  sandboxUrl: vine.string().trim().minLength(1).maxLength(500),
  connectionHeaders: vine
    .array(
      vine.object({
        name: vine.string().trim().minLength(1).maxLength(100),
        value: vine.string().minLength(1).maxLength(2000),
      })
    )
    .minLength(1)
    .maxLength(20),
})
