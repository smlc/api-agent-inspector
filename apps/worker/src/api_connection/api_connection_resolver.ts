import {
  createSecretKeyring,
  decryptSecret,
  type EncryptedSecretEnvelope,
  type SecretKeyring,
} from "@api-agent-inspector/credential-crypto";
import type { ApiConnectionReference } from "@api-agent-inspector/shared";
import { parseApiConnectionSandboxUrl } from "@api-agent-inspector/shared";

export interface StoredApiConnectionVersion {
  sandboxUrl: string;
  revokedAt: Date | null;
  encryptedHeaders: EncryptedSecretEnvelope;
}

export interface ApiConnectionReader {
  read(
    tenantId: string,
    credentialRef: string,
  ): Promise<StoredApiConnectionVersion | null>;
}

export interface ApiConnectionEncryption {
  key: string;
  keyId: string;
}

export interface ApiConnectionHeader {
  name: string;
  value: string;
}

export interface ResolvedApiConnection {
  sandboxUrl: string;
  headers: ReadonlyArray<ApiConnectionHeader>;
}

export type ApiConnectionFailureReason =
  | "connection_missing"
  | "connection_revoked"
  | "connection_insecure"
  | "connection_host_mismatch"
  | "connection_unreadable";

export type ApiConnectionUnreadableMode =
  | "reader_failed"
  | "keyring_misconfigured"
  | "key_id_unconfigured"
  | "decrypt_failed"
  | "plaintext_not_json"
  | "header_shape_invalid";

export class ApiConnectionResolutionError extends Error {
  constructor(
    readonly reason: ApiConnectionFailureReason,
    readonly failureMode: ApiConnectionUnreadableMode | null = null,
    cause?: unknown,
  ) {
    super(`API connection resolution failed: ${reason}`, { cause });
    this.name = "ApiConnectionResolutionError";
  }

  get failureCategory(): "configuration" | "infrastructure" {
    return this.reason === "connection_unreadable"
      ? "infrastructure"
      : "configuration";
  }
}

export class ApiConnectionResolver {
  constructor(
    private readonly reader: ApiConnectionReader,
    private readonly encryption: ApiConnectionEncryption,
  ) {}

  async resolve(
    tenantId: string,
    reference: ApiConnectionReference,
  ): Promise<ResolvedApiConnection> {
    let stored: StoredApiConnectionVersion | null;
    try {
      stored = await this.reader.read(tenantId, reference.credentialRef);
    } catch (cause) {
      throw new ApiConnectionResolutionError(
        "connection_unreadable",
        "reader_failed",
        cause,
      );
    }
    if (stored === null) {
      throw new ApiConnectionResolutionError("connection_missing");
    }
    if (stored.revokedAt !== null) {
      throw new ApiConnectionResolutionError("connection_revoked");
    }
    if (!parseApiConnectionSandboxUrl(stored.sandboxUrl).ok) {
      throw new ApiConnectionResolutionError("connection_insecure");
    }

    let keyring: SecretKeyring;
    try {
      keyring = createSecretKeyring(this.encryption.key, this.encryption.keyId);
    } catch (cause) {
      throw unreadable("keyring_misconfigured", cause);
    }
    if (stored.encryptedHeaders.keyId !== this.encryption.keyId) {
      throw unreadable("key_id_unconfigured");
    }

    let plaintext: string;
    try {
      plaintext = await decryptSecret(stored.encryptedHeaders, keyring, {
        tenantId,
        credentialRef: reference.credentialRef,
      });
    } catch (cause) {
      throw unreadable("decrypt_failed", cause);
    }
    return {
      sandboxUrl: stored.sandboxUrl,
      headers: parseHeaders(plaintext),
    };
  }
}

function unreadable(
  mode: ApiConnectionUnreadableMode,
  cause?: unknown,
): ApiConnectionResolutionError {
  return new ApiConnectionResolutionError("connection_unreadable", mode, cause);
}

function parseHeaders(plaintext: string): ApiConnectionHeader[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(plaintext);
  } catch (cause) {
    throw unreadable("plaintext_not_json", cause);
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw unreadable("header_shape_invalid");
  }
  return parsed.map((entry: unknown) => {
    if (typeof entry !== "object" || entry === null) {
      throw unreadable("header_shape_invalid");
    }
    const header = entry as Partial<ApiConnectionHeader>;
    if (
      typeof header.name !== "string" ||
      header.name.trim() === "" ||
      typeof header.value !== "string" ||
      header.value === ""
    ) {
      throw unreadable("header_shape_invalid");
    }
    return { name: header.name, value: header.value };
  });
}
