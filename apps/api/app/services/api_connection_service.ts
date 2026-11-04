import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import {
  createSecretKeyring,
  defaultEncryptionKeyId,
  encryptSecret,
} from '@api-agent-inspector/credential-crypto'
import Api from '#models/api'
import ApiConnection from '#models/api_connection'

export interface ApiConnectionHeaderInput {
  name: string
  value: string
}

export interface SaveApiConnectionInput {
  sandboxUrl: string
  connectionHeaders: ApiConnectionHeaderInput[]
}

export class ApiConnectionValidationError extends Error {
  constructor(public readonly fieldErrors: Record<string, string>) {
    super('The API connection is invalid')
    this.name = 'ApiConnectionValidationError'
  }
}

export class ApiConnectionStorageError extends Error {
  constructor() {
    super('Secure credential storage is not configured')
    this.name = 'ApiConnectionStorageError'
  }
}

const headerNamePattern = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/
const reservedHeaderNames = new Set([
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
])
const maxHeaderValueLength = 2000

function isReservedHeaderName(name: string) {
  const lower = name.toLowerCase()
  return reservedHeaderNames.has(lower) || lower.startsWith('proxy-') || lower.startsWith('sec-')
}

function validateSandboxUrl(value: string) {
  const sandboxUrl = value.trim()
  let url: URL
  try {
    url = new URL(sandboxUrl)
  } catch {
    throw new ApiConnectionValidationError({
      sandboxUrl: 'Enter a full sandbox URL, starting with https://',
    })
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new ApiConnectionValidationError({
      sandboxUrl: 'Use an http or https URL without a username or password',
    })
  }
  return sandboxUrl
}

function validateHeaders(connectionHeaders: ApiConnectionHeaderInput[]) {
  const errors: Record<string, string> = {}
  const seen = new Set<string>()

  const normalized = connectionHeaders.map((header, index) => {
    const name = header.name.trim()
    const value = header.value.trim()
    const nameField = `connectionHeaders.${index}.name`
    const valueField = `connectionHeaders.${index}.value`

    if (!headerNamePattern.test(name)) {
      errors[nameField] = 'Use a valid HTTP header name, without spaces.'
    } else if (isReservedHeaderName(name)) {
      errors[nameField] = 'This header is reserved for the gateway.'
    } else if (seen.has(name.toLowerCase())) {
      errors[nameField] = 'Header names must be unique, regardless of casing.'
    } else {
      seen.add(name.toLowerCase())
    }

    if (!value) {
      errors[valueField] = 'Enter a value for this header.'
    } else if (/[\r\n\0]/.test(value) || value.length > maxHeaderValueLength) {
      errors[valueField] = 'Header values must be one line of up to 2000 characters.'
    }

    return { name, value }
  })

  if (Object.keys(errors).length > 0) throw new ApiConnectionValidationError(errors)
  return normalized
}

function credentialRefFor(apiPublicId: string) {
  return `apiconn:${apiPublicId}`
}

export default class ApiConnectionService {
  isStorageReady() {
    try {
      this.keyring()
      return true
    } catch {
      return false
    }
  }

  async listApis() {
    const [apis, connections] = await Promise.all([
      Api.query().orderBy('name', 'asc'),
      ApiConnection.query(),
    ])
    const connectionByApi = new Map(connections.map((connection) => [connection.apiId, connection]))

    return apis.map((api) => ({
      ...this.toApiView(api),
      connection: this.toConnectionView(connectionByApi.get(api.id)),
    }))
  }

  async find(publicId: string) {
    const api = await Api.query().where('publicId', publicId).firstOrFail()
    const connection = await ApiConnection.query().where('apiId', api.id).first()
    return {
      api: this.toApiView(api),
      connection: this.toConnectionView(connection ?? undefined),
    }
  }

  async save(publicId: string, input: SaveApiConnectionInput) {
    const api = await Api.query().where('publicId', publicId).firstOrFail()
    const sandboxUrl = validateSandboxUrl(input.sandboxUrl)
    const headers = validateHeaders(input.connectionHeaders)
    const envelope = await encryptSecret(JSON.stringify(headers), this.keyring(), {
      tenantId: api.tenantId,
      credentialRef: credentialRefFor(api.publicId),
    })
    const values = {
      sandboxUrl,
      headerNames: JSON.stringify(headers.map((header) => header.name)),
      encryptedHeaders: JSON.stringify(envelope),
    }

    const saved = await db.transaction(async (trx) => {
      const existing = await ApiConnection.query({ client: trx }).where('apiId', api.id).first()
      if (existing) return existing.useTransaction(trx).merge(values).save()
      return ApiConnection.create({ apiId: api.id, ...values }, { client: trx })
    })

    return this.toConnectionView(saved)!
  }

  private toApiView(api: Api) {
    return {
      id: api.publicId,
      name: api.name,
      description: api.description,
      docsUrl: api.docsUrl,
      createdAt: api.createdAt.toISO()!,
    }
  }

  private toConnectionView(connection: ApiConnection | undefined) {
    if (!connection) return null
    return {
      sandboxUrl: connection.sandboxUrl,
      sandboxHost: new URL(connection.sandboxUrl).host,
      headerNames: JSON.parse(connection.headerNames) as string[],
      updatedAt: (connection.updatedAt ?? connection.createdAt).toISO()!,
    }
  }

  private keyring() {
    const key = env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY')
    if (!key) throw new ApiConnectionStorageError()
    try {
      return createSecretKeyring(
        key,
        env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY_ID') || defaultEncryptionKeyId
      )
    } catch {
      throw new ApiConnectionStorageError()
    }
  }
}
