import {
  isImmutableVersionPin,
  normalizeImmutableVersionPin,
  serializeImmutableVersionPin,
  validateImmutableVersionPin,
} from "./index.js";
import { describe, expect, it } from "vitest";

const validPin = {
  displayValue: " Go 1.24 ",
  immutableRef: " docker.io/library/golang@sha256:abc123 ",
  digest: `sha256:${"a".repeat(64)}`,
  source: " runtime registry ",
  owner: " platform ",
};

describe("shared", () => {
  it("loads", () => {
    expect(true).toBe(true);
  });

  it("validates a complete immutable pin", () => {
    expect(validateImmutableVersionPin(validPin)).toEqual([]);
    expect(isImmutableVersionPin(validPin)).toBe(true);
  });

  it("rejects incomplete and mutable pins", () => {
    expect(
      validateImmutableVersionPin({
        ...validPin,
        displayValue: "",
        immutableRef: "latest",
        digest: "sha256:not-a-digest",
      }),
    ).toEqual([
      { field: "displayValue", message: "must be a non-empty string" },
      { field: "immutableRef", message: "must not use a mutable reference alias" },
      {
        field: "digest",
        message: "must be a SHA-256 digest in sha256:<hex> format",
      },
    ]);
  });

  it("rejects secret-like metadata", () => {
    expect(
      validateImmutableVersionPin({ ...validPin, source: "api-key registry" }),
    ).toContainEqual({ field: "source", message: "must not contain secret-like metadata" });
  });

  it("normalizes and serializes pins deterministically", () => {
    const normalized = normalizeImmutableVersionPin(validPin);

    expect(normalized).toEqual({
      displayValue: "Go 1.24",
      immutableRef: "docker.io/library/golang@sha256:abc123",
      digest: `sha256:${"a".repeat(64)}`,
      source: "runtime registry",
      owner: "platform",
    });
    expect(serializeImmutableVersionPin(validPin)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("changes the canonical serialization when the digest changes", () => {
    const changed = {
      ...validPin,
      digest: `sha256:${"b".repeat(64)}`,
    };

    expect(serializeImmutableVersionPin(validPin)).not.toBe(
      serializeImmutableVersionPin(changed),
    );
  });
});
