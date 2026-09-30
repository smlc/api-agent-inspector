import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";
import { Option, Schema } from "effect";

const evaluationRunQueueMessageSchema = Schema.Struct({
  evaluationId: Schema.String.check(
    Schema.isPattern(/^eval_[A-Za-z0-9_-]{15}$/),
  ),
  tenantId: Schema.String.check(
    Schema.isPattern(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i),
  ),
  runId: Schema.String.check(Schema.isPattern(/^run_[A-Za-z0-9_-]{15}$/)),
  runInternalId: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  attempt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
});

const decodeEvaluationRunQueueMessage = Schema.decodeUnknownOption(
  evaluationRunQueueMessageSchema,
  { onExcessProperty: "error" },
);

export const parseEvaluationRunQueueMessage = (
  value: unknown,
): EvaluationRunQueueMessage | null =>
  Option.getOrNull(decodeEvaluationRunQueueMessage(value));
