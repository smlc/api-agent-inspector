import { ApiSchema } from '#database/schema'
import { nanoid } from 'nanoid'
import { beforeCreate } from '@adonisjs/lucid/orm'
import { compose } from '@adonisjs/core/helpers'
import { withTenantScope } from '#models/mixins/with_tenant_scope'

export default class Api extends compose(ApiSchema, withTenantScope()) {
  @beforeCreate()
  static assignPublicId(api: Api) {
    api.publicId ??= `api_${nanoid(15)}`
  }
}
