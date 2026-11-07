import db from '@adonisjs/lucid/services/db'
import { DateTime } from 'luxon'
import { encryptSecret } from '@api-agent-inspector/credential-crypto'
import {
  checkApiConnectionHeader,
  parseApiConnectionSandboxUrl,
  type ApiConnectionHeaderInput,
} from '@api-agent-inspector/shared'
import Api from '#models/api'
import ApiConnection from '#models/api_connection'
import { toConnectionView } from '#services/api_connection_view'
import { loadCredentialKeyring } from '#services/credential_keyring'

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

export function apiConnectionCredentialRef(apiPublicId: string) {
  return `apiconn:${apiPublicId}`
}

function validateSandboxUrl(value: string) {
  const result = parseApiConnectionSandboxUrl(value)
  if (!result.ok) {
    throw new ApiConnectionValidationError({
      sandboxUrl:
        result.reason === 'malformed'
          ? 'Enter a full sandbox URL, starting with https://'
          : 'Use an http or https URL without a username or password',
    })
  }
  return value.trim()
}

function validateHeaders(connectionHeaders: ApiConnectionHeaderInput[]) {
  const errors: Record<string, string> = {}
  const seen = new Set<string>()

  const normalized = connectionHeaders.map((header, index) => {
    const name = header.name.trim()
    const value = header.value.trim()
    const fieldErrors = checkApiConnectionHeader(name, value, seen)
    if (!value) fieldErrors.value = 'Enter a value for this header.'

    if (fieldErrors.name) errors[`connectionHeaders.${index}.name`] = fieldErrors.name
    if (fieldErrors.value) errors[`connectionHeaders.${index}.value`] = fieldErrors.value
    return { name, value }
  })

  if (Object.keys(errors).length > 0) throw new ApiConnectionValidationError(errors)
  return normalized
}

export default class ApiConnectionService {
  isStorageReady() {
    return loadCredentialKeyring() !== null
  }

  async save(publicId: string, input: SaveApiConnectionInput) {
    const api = await Api.query().where('publicId', publicId).firstOrFail()
    const sandboxUrl = validateSandboxUrl(input.sandboxUrl)
    const headers = validateHeaders(input.connectionHeaders)
    const envelope = await encryptSecret(JSON.stringify(headers), this.keyring(), {
      tenantId: api.tenantId,
      credentialRef: apiConnectionCredentialRef(api.publicId),
    })
    const now = DateTime.now().toFormat(ApiConnection.query().client.dialect.dateTimeFormat)
    await db
      .knexQuery()
      .table('api_connections')
      .insert({
        tenant_id: api.tenantId,
        api_id: api.id,
        sandbox_url: sandboxUrl,
        header_names: JSON.stringify(headers.map((header) => header.name)),
        encrypted_headers: JSON.stringify(envelope),
        created_at: now,
        updated_at: now,
      })
      .onConflict('api_id')
      .merge(['sandbox_url', 'header_names', 'encrypted_headers', 'updated_at'])

    const saved = await ApiConnection.query().where('apiId', api.id).firstOrFail()
    return toConnectionView(saved)!
  }

  private keyring() {
    const keyring = loadCredentialKeyring()
    if (!keyring) throw new ApiConnectionStorageError()
    return keyring
  }
}
