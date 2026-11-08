import {
  OPENROUTER_MODELS_URL,
  PROVIDER_CATALOG_CONFIGS,
  validateProviderCatalogConfig,
} from "./provider_catalog_config.js";
import { agentModelProviderIds } from "../common/ids.js";
import { describe, expect, it } from "vitest";

describe("provider catalog config", () => {
  it("exposes the shared public OpenRouter endpoint", () => {
    expect(OPENROUTER_MODELS_URL).toBe("https://openrouter.ai/api/v1/models");
  });

  it("has curated fallbacks for every provider", () => {
    for (const provider of agentModelProviderIds) {
      const config = PROVIDER_CATALOG_CONFIGS[provider];
      expect(config.provider).toBe(provider);
      expect(config.curatedModels.length).toBeGreaterThan(0);
      expect(config.curatedModels.length).toBeLessThanOrEqual(10);
      expect(validateProviderCatalogConfig(config)).toEqual([]);
    }
  });

  it("keeps the acceptance-curated Anthropic slice complete", () => {
    const ids = PROVIDER_CATALOG_CONFIGS.anthropic.curatedModels.map(
      (model) => model.id,
    );
    expect(ids).toEqual(
      expect.arrayContaining([
        "claude-haiku-5.5",
        "claude-sonnet-5.5",
        "claude-opus-5.5",
        "claude-fable-5.1",
        "claude-opus-5",
        "claude-sonnet-5",
      ]),
    );
    expect(ids).toHaveLength(6);
  });

  it("orders Anthropic curated models flagship-first", () => {
    const ids = PROVIDER_CATALOG_CONFIGS.anthropic.curatedModels.map(
      (model) => model.id,
    );
    expect(ids.indexOf("claude-opus-5.5")).toBeLessThan(
      ids.indexOf("claude-haiku-5.5"),
    );
  });
});
