import { parseApiConnectionSandboxUrl } from '@api-agent-inspector/shared'
import type Api from '#models/api'
import type ApiConnection from '#models/api_connection'

export function toApiView(api: Api) {
  return {
    id: api.publicId,
    name: api.name,
    description: api.description,
    docsUrl: api.docsUrl,
    createdAt: api.createdAt.toISO()!,
  }
}

export function toConnectionView(connection: ApiConnection | undefined) {
  if (!connection) return null
  return {
    sandboxUrl: connection.sandboxUrl,
    sandboxHost: new URL(connection.sandboxUrl).host,
    usable: parseApiConnectionSandboxUrl(connection.sandboxUrl).ok,
    headerNames: connection.headerNames,
    updatedAt: (connection.updatedAt ?? connection.createdAt).toISO()!,
  }
}
