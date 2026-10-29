import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./index.js";

const key = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));

describe("encrypted secrets", () => {
  it("encrypts and decrypts without storing the plaintext in the envelope", async () => {
    const secret = "provider-api-key-123";
    const envelope = await encryptSecret(secret, key);

    expect(envelope.version).toBe(1);
    expect(JSON.stringify(envelope)).not.toContain(secret);
    await expect(decryptSecret(envelope, key)).resolves.toBe(secret);
  });

  it("uses a fresh initialization vector for every encryption", async () => {
    const first = await encryptSecret("same-key", key);
    const second = await encryptSecret("same-key", key);

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("rejects invalid keys and tampered ciphertext", async () => {
    await expect(encryptSecret("key", "bad-key")).rejects.toThrow();
    const envelope = await encryptSecret("provider-api-key-123", key);
    await expect(
      decryptSecret({ ...envelope, ciphertext: btoa("tampered") }, key),
    ).rejects.toThrow();
  });
});
