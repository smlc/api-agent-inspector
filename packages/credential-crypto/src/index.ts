export const defaultEncryptionKeyId = "v1";

const envelopeVersion = 2;
const keyIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

export interface EncryptedSecretEnvelope {
  version: 2;
  keyId: string;
  iv: string;
  ciphertext: string;
}

export interface SecretBinding {
  tenantId: string;
  credentialRef: string;
}

export interface SecretKeyring {
  readonly currentKeyId: string;
  readonly keys: ReadonlyMap<string, string>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeKey(base64Key: string): Uint8Array {
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(base64Key);
  } catch {
    throw new TypeError("Credential encryption key must be base64 encoded");
  }
  if (bytes.byteLength !== 32) {
    throw new TypeError("Credential encryption key must contain 32 bytes");
  }
  return bytes;
}

function associatedData(binding: SecretBinding): Uint8Array {
  return encoder.encode(
    JSON.stringify([
      "agent-profile-credential",
      binding.tenantId,
      binding.credentialRef,
    ]),
  );
}

export function createSecretKeyring(
  base64Key: string,
  keyId: string = defaultEncryptionKeyId,
): SecretKeyring {
  if (!keyIdPattern.test(keyId)) {
    throw new TypeError("Credential encryption key id is invalid");
  }
  decodeKey(base64Key);
  return { currentKeyId: keyId, keys: new Map([[keyId, base64Key]]) };
}

async function importKey(
  keyring: SecretKeyring,
  keyId: string,
): Promise<CryptoKey> {
  const base64Key = keyring.keys.get(keyId);
  if (base64Key === undefined) {
    throw new TypeError("Credential encryption key id is not configured");
  }
  const bytes = decodeKey(base64Key);
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(bytes).buffer,
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptSecret(
  secret: string,
  keyring: SecretKeyring,
  binding: SecretBinding,
): Promise<EncryptedSecretEnvelope> {
  if (secret.length === 0) throw new TypeError("Secret must not be empty");
  const keyId = keyring.currentKeyId;
  const key = await importKey(keyring, keyId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: Uint8Array.from(associatedData(binding)).buffer,
    },
    key,
    encoder.encode(secret),
  );
  return {
    version: envelopeVersion,
    keyId,
    iv: encodeBase64(iv),
    ciphertext: encodeBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptSecret(
  envelope: EncryptedSecretEnvelope,
  keyring: SecretKeyring,
  binding: SecretBinding,
): Promise<string> {
  if (envelope.version !== envelopeVersion) {
    throw new TypeError("Unsupported secret envelope version");
  }
  const key = await importKey(keyring, envelope.keyId);
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: Uint8Array.from(decodeBase64(envelope.iv)).buffer,
      additionalData: Uint8Array.from(associatedData(binding)).buffer,
    },
    key,
    Uint8Array.from(decodeBase64(envelope.ciphertext)).buffer,
  );
  return decoder.decode(plaintext);
}
