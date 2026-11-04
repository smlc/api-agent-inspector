export type ApiSummary = {
  id: string
  name: string
  description: string | null
  docsUrl: string
  createdAt: string
}

export type ApiConnectionView = {
  sandboxUrl: string
  sandboxHost: string
  headerNames: string[]
  updatedAt: string
}

export type ApiListItem = ApiSummary & {
  connection: ApiConnectionView | null
}

export const reservedHeaderNames = [
  'host',
  'connection',
  'content-length',
  'transfer-encoding',
  'trailer',
  'te',
  'upgrade',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
]

export function isReservedHeaderName(name: string) {
  const lower = name.toLowerCase()
  return (
    reservedHeaderNames.includes(lower) || lower.startsWith('proxy-') || lower.startsWith('sec-')
  )
}

export const headerNamePattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/

export function httpSandboxHost(value: string) {
  try {
    const url = new URL(value.trim())
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return ''
    return url.host
  } catch {
    return ''
  }
}
