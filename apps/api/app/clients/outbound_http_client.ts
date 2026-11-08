export type OutboundHttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete'

export interface OutboundHttpRequest {
  url: string
  method: OutboundHttpMethod
  headers?: Record<string, string>
  json?: unknown
  timeoutMs?: number
}

export interface OutboundHttpResponse {
  status: number
  ok: boolean
  body?: unknown
  json?: unknown
}

export abstract class OutboundHttpClient {
  abstract request(input: OutboundHttpRequest): Promise<OutboundHttpResponse>
}
