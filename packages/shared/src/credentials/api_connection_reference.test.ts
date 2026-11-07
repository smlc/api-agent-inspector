import { describe, expect, it } from "vitest";
import {
  apiConnectionCredentialRef,
  isApiConnectionReference,
} from "./api_connection_reference.js";

describe("api connection reference", () => {
  it("builds one reference per version of an API connection", () => {
    expect(apiConnectionCredentialRef("api_ZsIylPM6qgM", 3)).toBe(
      "apiconn:api_ZsIylPM6qgM:v3",
    );
  });

  it("accepts only references whose version matches the reference", () => {
    expect(
      isApiConnectionReference({
        credentialRef: "apiconn:api_ZsIylPM6qgM:v3",
        version: 3,
      }),
    ).toBe(true);
    expect(
      isApiConnectionReference({
        credentialRef: "apiconn:api_ZsIylPM6qgM:v3",
        version: 2,
      }),
    ).toBe(false);
    expect(
      isApiConnectionReference({
        credentialRef: "apiconn:api_ZsIylPM6qgM:v0",
        version: 0,
      }),
    ).toBe(false);
    expect(
      isApiConnectionReference({
        credentialRef: "credref_run_01",
        version: 1,
      }),
    ).toBe(false);
    expect(isApiConnectionReference({ credentialRef: "apiconn:api_x:v1.5", version: 1.5 })).toBe(
      false,
    );
    expect(isApiConnectionReference(undefined)).toBe(false);
  });
});
