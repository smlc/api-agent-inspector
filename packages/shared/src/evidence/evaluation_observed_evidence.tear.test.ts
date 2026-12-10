import { expect } from "vitest";
import { gen, property } from "@anomaly/tear/pbt";
import { propTest } from "@anomaly/tear/pbt/vitest";
import { validObservedEvidence } from "../fixtures/valid_contracts.js";
import {
  isEvaluationObservedEvidence,
  normalizeEvaluationObservedEvidence,
  serializeEvaluationObservedEvidence,
  validateEvaluationObservedEvidence,
  type EvaluationObservedEvidence,
} from "./evaluation_observed_evidence.js";

const body = gen.option(
  gen.constantFrom(' {"a":1} ', "", "secret-token", "line\nbreak"),
  { nil: undefined },
);

const interaction = gen.record({
  method: gen.constantFrom("GET", "post", "POST", "BAD METHOD", "M-SEARCH", ""),
  path: gen.constantFrom("/v1/resources", "/v1/x?y=1", "", "relative"),
  statusCode: gen.constantFrom(201, 200, 99, 600, 201.5),
  host: gen.option(
    gen.constantFrom(
      "api.example.com",
      "API.Example.COM",
      "api.example.com:8443",
      "https://api.example.com",
      "bad host",
      "localhost",
    ),
    { nil: undefined },
  ),
  requestBody: body,
  responseBody: body,
  durationMs: gen.option(gen.constantFrom(0, 42, -1, 1.5), {
    nil: undefined,
  }),
});

const evidence = gen
  .array(interaction, { minLength: 0, maxLength: 2 })
  .map((apiInteractions) => ({
    ...validObservedEvidence,
    apiInteractions,
  }));

propTest(
  "valid observed evidence round-trips and preserves interactions",
  { maxRuns: 400 },
  property(evidence, (value, cx) => {
    const candidate: unknown = value;
    const issues = validateEvaluationObservedEvidence(candidate);
    cx.collect(issues.length === 0 ? "valid" : "invalid");
    expect(isEvaluationObservedEvidence(candidate), "is-agrees-with-validate").toBe(
      issues.length === 0,
    );
    if (issues.length > 0) {
      return;
    }

    const ev = candidate as EvaluationObservedEvidence;
    const normalized = normalizeEvaluationObservedEvidence(ev);
    expect(
      JSON.parse(serializeEvaluationObservedEvidence(ev)),
      "serialize-parse-round-trip",
    ).toEqual(normalized);
    expect(
      serializeEvaluationObservedEvidence(ev),
      "serialize-is-stringify-of-normalize",
    ).toBe(JSON.stringify(normalized));

    normalized.apiInteractions.forEach((normalizedInteraction, index) => {
      const input = ev.apiInteractions[index];
      expect(normalizedInteraction.method, "method-uppercased").toBe(
        input.method.trim().toUpperCase(),
      );
      expect(normalizedInteraction.path, "path-preserved").toBe(input.path.trim());
      expect(normalizedInteraction.statusCode, "status-preserved").toBe(
        input.statusCode,
      );
      expect(normalizedInteraction.host, "host-lowercased").toBe(
        input.host?.trim().toLowerCase(),
      );
      expect(normalizedInteraction.requestBody, "request-body-verbatim").toBe(
        input.requestBody,
      );
      expect(normalizedInteraction.responseBody, "response-body-verbatim").toBe(
        input.responseBody,
      );
      expect(normalizedInteraction.durationMs, "duration-preserved").toBe(
        input.durationMs,
      );
    });
  }),
);
