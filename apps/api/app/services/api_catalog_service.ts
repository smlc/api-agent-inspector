import Api from '#models/api'
import ApiConnection from '#models/api_connection'
import { toApiView, toConnectionView } from '#services/api_connection_view'

export default class ApiCatalogService {
  async list() {
    const [apis, connections] = await Promise.all([
      Api.query().orderBy('name', 'asc'),
      ApiConnection.query(),
    ])
    const connectionByApi = new Map(connections.map((connection) => [connection.apiId, connection]))

    return apis.map((api) => ({
      ...toApiView(api),
      connection: toConnectionView(connectionByApi.get(api.id)),
    }))
  }

  async find(publicId: string) {
    const api = await Api.query().where('publicId', publicId).firstOrFail()
    const connection = await ApiConnection.query().where('apiId', api.id).first()
    return {
      api: toApiView(api),
      connection: toConnectionView(connection ?? undefined),
    }
  }
}
