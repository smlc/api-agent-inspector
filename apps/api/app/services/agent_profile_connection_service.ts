import app from '@adonisjs/core/services/app'
import { OutboundHttpClient } from '#clients/outbound_http_client'
import { findAgentProfileOption } from '#services/agent_profile_catalog'

export class AgentProfileConnectionError extends Error {
  constructor() {
    super('The provider rejected the API key or could not be reached')
    this.name = 'AgentProfileConnectionError'
  }
}

export default class AgentProfileConnectionService {
  constructor(private httpClient?: OutboundHttpClient) {}

  async verify(agentId: string, provider: string, apiKey: string) {
    const option = findAgentProfileOption(agentId, provider)
    if (!option) throw new AgentProfileConnectionError()

    const httpClient = this.httpClient ?? (await app.container.make(OutboundHttpClient))
    const headers: Record<string, string> = {
      [option.apiHeader]: `${option.apiPrefix ?? ''}${apiKey}`,
    }
    if (option.provider === 'anthropic') headers['anthropic-version'] = '2023-06-01'

    try {
      const response = await httpClient.request({
        url: option.connectionUrl,
        method: 'get',
        headers,
        timeoutMs: 10000,
      })
      if (response.ok) return
    } catch {
      throw new AgentProfileConnectionError()
    }

    throw new AgentProfileConnectionError()
  }
}
