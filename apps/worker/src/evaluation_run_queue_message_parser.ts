import type { EvaluationRunQueueMessage } from "@api-agent-inspector/shared";

const expectedFields: ReadonlySet<string> = new Set([
  "evaluationId",
  "tenantId",
  "runId",
  "runInternalId",
  "attempt",
]);
const tenantIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const publicIdPattern = /^[A-Za-z0-9_-]{15}$/;

export const parseEvaluationRunQueueMessage = (
  value: unknown,
): EvaluationRunQueueMessage | null => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }

  const fields = Object.keys(value);
  if (
    fields.length !== expectedFields.size ||
    fields.some((field) => !expectedFields.has(field))
  ) {
    return null;
  }

  const message = value as Record<string, unknown>;
  if (
    typeof message.evaluationId !== "string" ||
    !message.evaluationId.startsWith("eval_") ||
    !publicIdPattern.test(message.evaluationId.slice("eval_".length)) ||
    typeof message.runId !== "string" ||
    !message.runId.startsWith("run_") ||
    !publicIdPattern.test(message.runId.slice("run_".length)) ||
    typeof message.tenantId !== "string" ||
    !tenantIdPattern.test(message.tenantId) ||
    !Number.isSafeInteger(message.runInternalId) ||
    (message.runInternalId as number) < 1 ||
    !Number.isSafeInteger(message.attempt) ||
    (message.attempt as number) < 1
  ) {
    return null;
  }

  return {
    evaluationId: message.evaluationId,
    tenantId: message.tenantId,
    runId: message.runId,
    runInternalId: message.runInternalId as number,
    attempt: message.attempt as number,
  };
};
