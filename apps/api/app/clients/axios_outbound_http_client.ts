import axios from 'axios'
import {
  OutboundHttpClient,
  type OutboundHttpRequest,
  type OutboundHttpResponse,
} from './outbound_http_client.js'

const defaultTimeoutMs = 10_000

export default class AxiosOutboundHttpClient extends OutboundHttpClient {
  async request(input: OutboundHttpRequest): Promise<OutboundHttpResponse> {
    const response = await axios.request({
      url: input.url,
      method: input.method,
      headers: input.headers,
      data: input.json,
      timeout: input.timeoutMs ?? defaultTimeoutMs,
      validateStatus: () => true,
    })

    return {
      status: response.status,
      ok: response.status >= 200 && response.status < 300,
      body: response.data,
    }
  }
}
