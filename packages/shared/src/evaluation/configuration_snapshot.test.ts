import { describe, expect, it } from "vitest";
import {
  isEvaluationConfigurationSnapshot,
  normalizeEvaluationConfigurationSnapshot,
  serializeEvaluationConfigurationSnapshot,
  validateEvaluationConfigurationSnapshot,
} from "./configuration_snapshot.js";
import type { EvaluationConfigurationSnapshot } from "./configuration_snapshot.js";
import {
  completeConfigurationSnapshot,
  invalidConfigurationSnapshotFixtures,
} from "../fixtures/immutable_pins.js";

describe("evaluation configuration snapshot", () => {
  it("validates a complete resolved snapshot", () => {
    expect(
      validateEvaluationConfigurationSnapshot(completeConfigurationSnapshot),
    ).toEqual([]);
    expect(
      isEvaluationConfigurationSnapshot(completeConfigurationSnapshot),
    ).toBe(true);
  });

  it("normalizes and serializes the snapshot", () => {
    const snapshot: EvaluationConfigurationSnapshot = {
      ...completeConfigurationSnapshot,
      apiId: " api_123456789012345 ",
      scenario: "  Create a resource  ",
      shared: {
        ...completeConfigurationSnapshot.shared,
        execution: {
          ...completeConfigurationSnapshot.shared.execution,
          networkPolicy: {
            ...completeConfigurationSnapshot.shared.execution.networkPolicy,
            allowedHosts: [" docs.example.com ", "api.example.com"],
          },
        },
      },
    };

    const normalized = normalizeEvaluationConfigurationSnapshot(snapshot);

    expect(normalized.apiId).toBe("api_123456789012345");
    expect(normalized.scenario).toBe("Create a resource");
    expect(normalized.shared.execution.networkPolicy.allowedHosts).toEqual([
      "api.example.com",
      "docs.example.com",
    ]);
    expect(serializeEvaluationConfigurationSnapshot(snapshot)).toBe(
      JSON.stringify(normalized),
    );
  });

  it("accepts the serialized fixture round trip", () => {
    const serialized = serializeEvaluationConfigurationSnapshot(
      completeConfigurationSnapshot,
    );
    const decoded: unknown = JSON.parse(serialized);

    expect(validateEvaluationConfigurationSnapshot(decoded)).toEqual([]);
    expect(decoded).toEqual(
      normalizeEvaluationConfigurationSnapshot(completeConfigurationSnapshot),
    );
  });

  it("stores profile configuration and opaque credential references without raw keys", () => {
    const snapshot: EvaluationConfigurationSnapshot = {
      ...completeConfigurationSnapshot,
      agentProfiles: [
        {
          profileId: "agent_123456789012345",
          agentId: "codex",
          provider: "openai",
          model: "gpt-5",
          reasoningEffort: "high",
          credentialRef: "agentcred_123456789012345",
        },
      ],
    };

    expect(validateEvaluationConfigurationSnapshot(snapshot)).toEqual([]);
    expect(
      JSON.stringify(normalizeEvaluationConfigurationSnapshot(snapshot)),
    ).not.toContain("api-key-value");
  });

  it("rejects duplicate profile selections for one harness", () => {
    const profiles = ["first", "second"].map((profileId) => ({
      profileId,
      agentId: "codex",
      provider: "openai",
      model: "gpt-5",
      reasoningEffort: "high",
      credentialRef: `agentcred_${profileId}`,
    }));

    expect(
      validateEvaluationConfigurationSnapshot({
        ...completeConfigurationSnapshot,
        agentProfiles: profiles,
      }).map((issue) => issue.field),
    ).toContain("agentProfiles[1].agentId");
  });

  it("treats an empty scenario as null", () => {
    const normalized = normalizeEvaluationConfigurationSnapshot({
      ...completeConfigurationSnapshot,
      scenario: "",
    });

    expect(normalized.scenario).toBeNull();
  });

  it.each(invalidConfigurationSnapshotFixtures)(
    "rejects $name",
    ({ value, expectedField }) => {
      expect(
        validateEvaluationConfigurationSnapshot(value).map(
          (issue) => issue.field,
        ),
      ).toContain(expectedField);
    },
  );
});
