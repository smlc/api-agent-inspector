export interface RunLogIdentity {
  evaluationId: string;
  runId: string;
  attempt: number;
}

export const runLogFields = (identity: RunLogIdentity) => ({
  evaluationId: identity.evaluationId,
  runId: identity.runId,
  attempt: identity.attempt,
});
