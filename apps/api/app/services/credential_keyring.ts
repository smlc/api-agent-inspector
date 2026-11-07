import env from '#start/env'
import {
  createSecretKeyring,
  defaultEncryptionKeyId,
  type SecretKeyring,
} from '@api-agent-inspector/credential-crypto'

export function loadCredentialKeyring(): SecretKeyring | null {
  const key = env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY')
  if (!key) return null
  try {
    return createSecretKeyring(
      key,
      env.get('AGENT_CREDENTIAL_ENCRYPTION_KEY_ID') || defaultEncryptionKeyId
    )
  } catch {
    return null
  }
}
