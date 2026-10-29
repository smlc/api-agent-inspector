import { describe, expect, it } from "vitest";
import {
  createSecretKeyring,
  decryptSecret,
  encryptSecret,
  type SecretBinding,
} from "./index.js";

const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const keyring = createSecretKeyring(key);
const binding: SecretBinding = {
  tenantId: "tenant-1",
  credentialRef: "agentcred_123456789012345",
};

describe("encrypted secrets", () => {
  it("encrypts and decrypts without storing the plaintext in the envelope", async () => {
    const secret = "provider-api-key-123";
    const envelope = await encryptSecret(secret, keyring, binding);

    expect(envelope.version).toBe(2);
    expect(envelope.keyId).toBe("v1");
    expect(JSON.stringify(envelope)).not.toContain(secret);
    await expect(decryptSecret(envelope, keyring, binding)).resolves.toBe(secret);
  });

  it("uses a fresh initialization vector for every encryption", async () => {
    const first = await encryptSecret("same-key", keyring, binding);
    const second = await encryptSecret("same-key", keyring, binding);

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("rejects a ciphertext moved to another tenant or credential", async () => {
    const envelope = await encryptSecret("provider-api-key-123", keyring, binding);

    await expect(
      decryptSecret(envelope, keyring, { ...binding, tenantId: "tenant-2" }),
    ).rejects.toThrow();
    await expect(
      decryptSecret(envelope, keyring, {
        ...binding,
        credentialRef: "agentcred_other_ref_1234",
      }),
    ).rejects.toThrow();
  });

  it("rejects ciphertext whose key id is not configured", async () => {
    const envelope = await encryptSecret("provider-api-key-123", keyring, binding);

    await expect(
      decryptSecret({ ...envelope, keyId: "v2" }, keyring, binding),
    ).rejects.toThrow("not configured");
  });

  it("rejects an envelope with an unsupported version", async () => {
    const envelope = await encryptSecret("provider-api-key-123", keyring, binding);

    await expect(
      decryptSecret({ ...envelope, version: 1 } as never, keyring, binding),
    ).rejects.toThrow("Unsupported secret envelope version");
  });

  it("rejects tampered ciphertext", async () => {
    const envelope = await encryptSecret("provider-api-key-123", keyring, binding);

    await expect(
      decryptSecret({ ...envelope, ciphertext: btoa("tampered") }, keyring, binding),
    ).rejects.toThrow();
  });

  it("validates the key at keyring creation with one rule set", () => {
    expect(() => createSecretKeyring("bad-key")).toThrow();
    expect(() => createSecretKeyring(btoa("too-short"))).toThrow("32 bytes");
    expect(() => createSecretKeyring(key, "bad id!")).toThrow("key id is invalid");
  });
});
