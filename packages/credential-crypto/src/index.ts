export interface EncryptedSecretEnvelope {
  version: 1;
  iv: string;
  ciphertext: string;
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

async function importKey(base64Key: string): Promise<CryptoKey> {
  let bytes: Uint8Array;
  try {
    bytes = decodeBase64(base64Key);
  } catch {
    throw new TypeError("Credential encryption key must be base64 encoded");
  }
  if (bytes.byteLength !== 32) {
    throw new TypeError("Credential encryption key must contain 32 bytes");
  }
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
  base64Key: string,
): Promise<EncryptedSecretEnvelope> {
  if (secret.length === 0) throw new TypeError("Secret must not be empty");
  const key = await importKey(base64Key);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(secret),
  );
  return {
    version: 1,
    iv: encodeBase64(iv),
    ciphertext: encodeBase64(new Uint8Array(ciphertext)),
  };
}

export async function decryptSecret(
  envelope: EncryptedSecretEnvelope,
  base64Key: string,
): Promise<string> {
  if (envelope.version !== 1)
    throw new TypeError("Unsupported secret envelope version");
  const key = await importKey(base64Key);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: Uint8Array.from(decodeBase64(envelope.iv)).buffer },
    key,
    Uint8Array.from(decodeBase64(envelope.ciphertext)).buffer,
  );
  return decoder.decode(plaintext);
}
