import {
  isProviderModel,
  normalizeProviderModel,
  serializeProviderModel,
  validateProviderModel,
} from "./provider_model.js";
import { validProviderModel } from "../fixtures/valid_contracts.js";
import { describe, expect, it } from "vitest";

describe("provider model", () => {
  it("accepts a valid model", () => {
    expect(validateProviderModel(validProviderModel)).toEqual([]);
    expect(isProviderModel(validProviderModel)).toBe(true);
  });

  it("rejects unknown tiers, harnesses, and badges", () => {
    expect(
      validateProviderModel({
        ...validProviderModel,
        tier: "huge",
        compatibleHarnesses: ["unknown-harness"],
        badges: ["loved"],
        rank: -1,
      }),
    ).toEqual(
      expect.arrayContaining([
        { field: "tier", message: "must be a known model tier" },
        {
          field: "compatibleHarnesses[0]",
          message: "must be a known agent id",
        },
        { field: "badges[0]", message: "must be a known model badge" },
        { field: "rank", message: "must be a non-negative integer or null" },
      ]),
    );
    expect(isProviderModel({ ...validProviderModel, id: "" })).toBe(false);
  });

  it("normalizes and serializes deterministically", () => {
    const normalized = normalizeProviderModel({
      ...validProviderModel,
      id: "  gpt-5  ",
      reasoningEfforts: ["low", "low", " high "],
    });
    expect(normalized.id).toBe("gpt-5");
    expect(normalized.reasoningEfforts).toEqual(["low", "high"]);
    expect(serializeProviderModel(validProviderModel)).toBe(
      JSON.stringify(normalizeProviderModel(validProviderModel)),
    );
  });
});
