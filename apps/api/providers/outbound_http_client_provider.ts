import type { ApplicationService } from '@adonisjs/core/types'
import AxiosOutboundHttpClient from '#clients/axios_outbound_http_client'
import { OutboundHttpClient } from '#clients/outbound_http_client'

export default class OutboundHttpClientProvider {
  constructor(protected app: ApplicationService) {}

  register() {
    this.app.container.singleton(OutboundHttpClient, () => new AxiosOutboundHttpClient())
  }
}
