import { type BaseModel } from '@adonisjs/lucid/orm'
import type {
  LucidModel,
  ModelAdapterOptions,
  ModelQueryBuilderContract,
} from '@adonisjs/lucid/types/model'
import type { NormalizeConstructor } from '@adonisjs/core/types/helpers'
import { TenantContext } from '#services/tenant_context'

export function withTenantScope(): <Model extends NormalizeConstructor<typeof BaseModel>>(
  superclass: Model
) => Model {
  return function tenantScopeMixin<Model extends NormalizeConstructor<typeof BaseModel>>(
    superclass: Model
  ): Model {
    class TenantScoped extends superclass {
      static query<M extends LucidModel, Result = InstanceType<M>>(
        this: M,
        options?: ModelAdapterOptions
      ): ModelQueryBuilderContract<M, Result> {
        const builder = super.query(options) as unknown as ModelQueryBuilderContract<M, Result>
        builder.where('tenant_id', TenantContext.getIdOrFail())
        return builder
      }

      static stampTenantId(model: object) {
        const tenantId = TenantContext.getIdOrFail()
        const row = model as { tenantId?: string | null }

        if (row.tenantId !== undefined && row.tenantId !== null && row.tenantId !== tenantId) {
          throw new Error('Tenant ID does not match active tenant context')
        }

        row.tenantId = tenantId
      }
    }

    TenantScoped.boot()
    TenantScoped.before('create', TenantScoped.stampTenantId.bind(TenantScoped))

    return TenantScoped as Model
  }
}
