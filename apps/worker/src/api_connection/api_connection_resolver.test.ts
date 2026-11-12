import {
  createSecretKeyring,
  defaultEncryptionKeyId,
  encryptSecret,
} from "@api-agent-inspector/credential-crypto";
import { describe, expect, it } from "vitest";
import {
  ApiConnectionResolutionError,
  ApiConnectionResolver,
  type ApiConnectionReader,
  type StoredApiConnectionVersion,
} from "./api_connection_resolver.js";

const tenantId = "00000000-0000-4000-8000-000000000001";
const credentialRef = "apiconn:api_123456789012345:v1";
const encryption = {
  key: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
  keyId: defaultEncryptionKeyId,
};
const headers = [
  { name: "Authorization", value: "Bearer synthetic-token" },
  { name: "X-Workspace-Id", value: "synthetic-workspace" },
];

async function storedVersion(
  overrides: Partial<StoredApiConnectionVersion> = {},
  forRef = credentialRef,
  forTenant = tenantId,
): Promise<StoredApiConnectionVersion> {
  const keyring = createSecretKeyring(encryption.key, encryption.keyId);
  return {
    sandboxUrl: "https://sandbox.example.test",
    revokedAt: null,
    encryptedHeaders: await encryptSecret(JSON.stringify(headers), keyring, {
      tenantId: forTenant,
      credentialRef: forRef,
    }),
    ...overrides,
  };
}

function readerReturning(
  version: StoredApiConnectionVersion | null,
): ApiConnectionReader {
  return { read: async () => version };
}

async function failureOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected resolution to fail");
}

describe("ApiConnectionResolver", () => {
  it("decrypts the pinned version's headers for the run", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(await storedVersion()),
      encryption,
    );

    await expect(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    ).resolves.toEqual({
      sandboxUrl: "https://sandbox.example.test",
      headers,
    });
  });

  it("fails a missing version as a configuration problem", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(null),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toBeInstanceOf(ApiConnectionResolutionError);
    expect(error).toMatchObject({
      reason: "connection_missing",
      failureCategory: "configuration",
    });
  });

  it("fails a revoked connection as a configuration problem", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(await storedVersion({ revokedAt: new Date() })),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_revoked",
      failureCategory: "configuration",
    });
  });

  it("fails a plain-http connection as a configuration problem", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(
        await storedVersion({ sandboxUrl: "http://sandbox.example.test" }),
      ),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_insecure",
      failureCategory: "configuration",
    });
  });

  it("fails a read error as an infrastructure problem", async () => {
    const readFailure = new Error("database unavailable");
    const resolver = new ApiConnectionResolver(
      {
        read: async () => {
          throw readFailure;
        },
      },
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_unreadable",
      failureCategory: "infrastructure",
      failureMode: "reader_failed",
    });
    expect(error).toHaveProperty("cause", readFailure);
  });

  it("fails a keyring that cannot be built as unreadable", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(await storedVersion()),
      { key: "not-a-32-byte-key", keyId: encryption.keyId },
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_unreadable",
      failureCategory: "infrastructure",
      failureMode: "keyring_misconfigured",
    });
    expect(error).toHaveProperty("cause.name", "TypeError");
  });

  it("fails an envelope whose key id the worker does not hold", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(await storedVersion()),
      { key: encryption.key, keyId: "v2" },
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_unreadable",
      failureMode: "key_id_unconfigured",
    });
  });

  it("fails an envelope the worker key cannot decrypt", async () => {
    const otherKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=";
    const resolver = new ApiConnectionResolver(
      readerReturning(await storedVersion()),
      { key: otherKey, keyId: encryption.keyId },
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_unreadable",
      failureMode: "decrypt_failed",
    });
    expect(error).toHaveProperty("cause.name", "OperationError");
    expect(String(error)).not.toContain("synthetic-token");
  });

  it("refuses headers encrypted for another tenant or reference", async () => {
    const otherTenant = await storedVersion(
      {},
      credentialRef,
      "00000000-0000-4000-8000-000000000002",
    );
    const resolver = new ApiConnectionResolver(
      readerReturning(otherTenant),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({ reason: "connection_unreadable" });
    expect(String(error)).not.toContain("synthetic-token");
  });

  it("refuses a decrypted payload that is not a header list", async () => {
    const keyring = createSecretKeyring(encryption.key, encryption.keyId);
    const malformed = await encryptSecret('{"Authorization":"x"}', keyring, {
      tenantId,
      credentialRef,
    });
    const resolver = new ApiConnectionResolver(
      readerReturning({
        sandboxUrl: "https://sandbox.example.test",
        revokedAt: null,
        encryptedHeaders: malformed,
      }),
      encryption,
    );

    await expect(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    ).rejects.toMatchObject({
      reason: "connection_unreadable",
      failureMode: "header_shape_invalid",
    });
  });

  it.each([
    ["an empty header list", "[]"],
    ["a header without a value", '[{"name":"Authorization"}]'],
    ["a null header entry", "[null]"],
    ["a header with a non-string name", '[{"name":42,"value":"x"}]'],
  ])("refuses %s as a header shape failure", async (_, payload) => {
    const keyring = createSecretKeyring(encryption.key, encryption.keyId);
    const malformed = await encryptSecret(payload, keyring, {
      tenantId,
      credentialRef,
    });
    const resolver = new ApiConnectionResolver(
      readerReturning({
        sandboxUrl: "https://sandbox.example.test",
        revokedAt: null,
        encryptedHeaders: malformed,
      }),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_unreadable",
      failureMode: "header_shape_invalid",
    });
  });

  it("refuses a decrypted payload that is not JSON", async () => {
    const keyring = createSecretKeyring(encryption.key, encryption.keyId);
    const malformed = await encryptSecret("Bearer synthetic-token", keyring, {
      tenantId,
      credentialRef,
    });
    const resolver = new ApiConnectionResolver(
      readerReturning({
        sandboxUrl: "https://sandbox.example.test",
        revokedAt: null,
        encryptedHeaders: malformed,
      }),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_unreadable",
      failureMode: "plaintext_not_json",
    });
    expect(error).toHaveProperty("cause.name", "SyntaxError");
    expect(String(error)).not.toContain("synthetic-token");
  });

  it("leaves the failure mode empty for configuration problems", async () => {
    const resolver = new ApiConnectionResolver(
      readerReturning(null),
      encryption,
    );

    const error = await failureOf(
      resolver.resolve(tenantId, { credentialRef, version: 1 }),
    );

    expect(error).toMatchObject({
      reason: "connection_missing",
      failureMode: null,
    });
  });
});
