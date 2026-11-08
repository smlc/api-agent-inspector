import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { DateTime } from 'luxon'
import { encryptSecret } from '@api-agent-inspector/credential-crypto'
import {
  apiConnectionCredentialRef,
  checkApiConnectionHeader,
  parseApiConnectionSandboxUrl,
  type ApiConnectionHeaderInput,
  type ApiConnectionReference,
} from '@api-agent-inspector/shared'
import Api from '#models/api'
import ApiConnection from '#models/api_connection'
import ApiConnectionVersion from '#models/api_connection_version'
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

export class ApiConnectionUnusableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ApiConnectionUnusableError'
  }
}

export class ApiConnectionRequiredError extends ApiConnectionUnusableError {
  constructor() {
    super('Connect this API before starting an evaluation')
    this.name = 'ApiConnectionRequiredError'
  }
}

export class ApiConnectionInsecureError extends ApiConnectionUnusableError {
  constructor() {
    super('Save this API connection again using an https sandbox URL')
    this.name = 'ApiConnectionInsecureError'
  }
}

export interface CurrentApiConnection {
  reference: ApiConnectionReference
  sandboxUrl: string
  sandboxHost: string
  headerNames: string[]
}

const nonTerminalRunStatuses = ['queued', 'claimed', 'provisioning', 'running', 'grading']

function validateSandboxUrl(value: string) {
  const result = parseApiConnectionSandboxUrl(value)
  if (!result.ok) {
    throw new ApiConnectionValidationError({
      sandboxUrl:
        result.reason === 'malformed'
          ? 'Enter a full sandbox URL, starting with https://'
          : 'Use an https URL without a username or password',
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

/**
 * Deletes versions that an older save superseded and that no unfinished run still pins.
 */
async function pruneUnusedVersions(
  client: TransactionClientContract,
  apiConnectionId: number,
  currentVersion: number
) {
  await ApiConnectionVersion.query({ client })
    .where('api_connection_id', apiConnectionId)
    .where('version', '<', currentVersion)
    .whereNotIn('credential_ref', (inUse) =>
      inUse
        .from('evaluations')
        .join('evaluation_runs', 'evaluation_runs.evaluation_id', 'evaluations.id')
        .select('evaluations.api_connection_ref')
        .whereNotNull('evaluations.api_connection_ref')
        .whereIn('evaluation_runs.status', nonTerminalRunStatuses)
    )
    .delete()
}

export default class ApiConnectionService {
  isStorageReady() {
    return loadCredentialKeyring() !== null
  }

  async save(publicId: string, input: SaveApiConnectionInput) {
    const api = await Api.query().where('publicId', publicId).firstOrFail()
    const sandboxUrl = validateSandboxUrl(input.sandboxUrl)
    const headers = validateHeaders(input.connectionHeaders)
    const keyring = this.keyring()

    await db.transaction(async (trx) => {
      await ApiConnection.lockTenantForConnectionWrites(trx)
      const existing = await ApiConnection.query({ client: trx }).where('apiId', api.id).first()
      const version = (existing?.version ?? 0) + 1
      const credentialRef = apiConnectionCredentialRef(api.publicId, version)
      const headerNames = headers.map((header) => header.name)
      const encryptedHeaders = await encryptSecret(JSON.stringify(headers), keyring, {
        tenantId: api.tenantId,
        credentialRef,
      })

      const connection = await ApiConnection.updateOrCreate(
        { apiId: api.id },
        { version, sandboxUrl, headerNames, encryptedHeaders, revokedAt: null },
        { client: trx }
      )
      await ApiConnectionVersion.create(
        {
          apiConnectionId: connection.id,
          version,
          credentialRef,
          sandboxUrl,
          headerNames,
          encryptedHeaders,
        },
        { client: trx }
      )
      await pruneUnusedVersions(trx, connection.id, version)
    })

    const saved = await ApiConnection.query().where('apiId', api.id).firstOrFail()
    return toConnectionView(saved)!
  }

  async revoke(publicId: string) {
    const api = await Api.query().where('publicId', publicId).firstOrFail()
    const connection = await ApiConnection.query().where('apiId', api.id).firstOrFail()
    if (connection.revokedAt === null) {
      connection.revokedAt = DateTime.now()
      await connection.save()
    }
  }

  async current(
    api: Pick<Api, 'id' | 'publicId'>,
    client?: TransactionClientContract
  ): Promise<CurrentApiConnection | null> {
    const connection = await ApiConnection.query(client ? { client } : {})
      .where('apiId', api.id)
      .first()
    if (!connection || connection.revokedAt) return null

    const sandbox = parseApiConnectionSandboxUrl(connection.sandboxUrl)
    if (!sandbox.ok) throw new ApiConnectionInsecureError()

    return {
      reference: {
        credentialRef: apiConnectionCredentialRef(api.publicId, connection.version),
        version: connection.version,
      },
      sandboxUrl: connection.sandboxUrl,
      sandboxHost: sandbox.url.host,
      headerNames: connection.headerNames,
    }
  }

  private keyring() {
    const keyring = loadCredentialKeyring()
    if (!keyring) throw new ApiConnectionStorageError()
    return keyring
  }
}
