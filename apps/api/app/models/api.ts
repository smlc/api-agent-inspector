import { ApiSchema } from '#database/schema'
import { nanoid } from 'nanoid'
import { beforeCreate } from '@adonisjs/lucid/orm'

export default class Api extends ApiSchema {
  @beforeCreate()
  static assignPublicId(api: Api) {
    api.publicId ??= `api_${nanoid(15)}`
  }
}
