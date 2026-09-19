import vine from '@vinejs/vine'

export const createApiValidator = vine.create({
  name: vine.string().trim().minLength(2).maxLength(120),
  description: vine.string().trim().maxLength(500).optional(),
  docsUrl: vine.string().trim().url().maxLength(500),
})
