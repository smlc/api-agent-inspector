import {
  isProviderModelCatalog,
  normalizeProviderModelCatalog,
  serializeProviderModelCatalog,
  validateProviderModelCatalog,
} from "./provider_model_catalog.js";
import { validProviderModelCatalog } from "../fixtures/valid_contracts.js";
import { describe, expect, it } from "vitest";

describe("provider model catalog", () => {
  it("accepts a valid catalog", () => {
    expect(validateProviderModelCatalog(validProviderModelCatalog)).toEqual([]);
    expect(isProviderModelCatalog(validProviderModelCatalog)).toBe(true);
  });

  it("rejects unknown providers and invalid nested models", () => {
    expect(
      validateProviderModelCatalog({
        ...validProviderModelCatalog,
        provider: "xai",
        models: [{ ...validProviderModelCatalog.models[0], id: "" }],
      }),
    ).toEqual(
      expect.arrayContaining([
        { field: "provider", message: "must be a known provider" },
        {
          field: "models[0].id",
          message: "must be a non-empty string",
        },
      ]),
    );
  });

  it("normalizes and serializes catalogs", () => {
    const normalized = normalizeProviderModelCatalog(validProviderModelCatalog);
    expect(normalized.providerName).toBe("OpenAI");
    expect(normalized.totalAvailable).toBe(1);
    expect(serializeProviderModelCatalog(validProviderModelCatalog)).toBe(
      JSON.stringify(normalized),
    );
  });
});
