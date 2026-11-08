import {
  createSecretKeyring,
  decryptSecret,
  type EncryptedSecretEnvelope,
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

export class ApiConnectionResolutionError extends Error {
  constructor(readonly reason: ApiConnectionFailureReason) {
    super(`API connection resolution failed: ${reason}`);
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
    } catch {
      throw new ApiConnectionResolutionError("connection_unreadable");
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

    try {
      const keyring = createSecretKeyring(
        this.encryption.key,
        this.encryption.keyId,
      );
      const plaintext = await decryptSecret(stored.encryptedHeaders, keyring, {
        tenantId,
        credentialRef: reference.credentialRef,
      });
      return {
        sandboxUrl: stored.sandboxUrl,
        headers: parseHeaders(plaintext),
      };
    } catch {
      throw new ApiConnectionResolutionError("connection_unreadable");
    }
  }
}

function parseHeaders(plaintext: string): ApiConnectionHeader[] {
  const parsed: unknown = JSON.parse(plaintext);
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error("API connection headers are malformed");
  }
  return parsed.map((entry: unknown) => {
    const header = entry as Partial<ApiConnectionHeader>;
    if (
      typeof header.name !== "string" ||
      header.name.trim() === "" ||
      typeof header.value !== "string" ||
      header.value === ""
    ) {
      throw new Error("API connection headers are malformed");
    }
    return { name: header.name, value: header.value };
  });
}
