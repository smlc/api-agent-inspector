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
    const resolver = new ApiConnectionResolver(
      {
        read: async () => {
          throw new Error("database unavailable");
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
    });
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
    ).rejects.toMatchObject({ reason: "connection_unreadable" });
  });
});
