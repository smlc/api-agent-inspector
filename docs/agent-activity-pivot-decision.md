# Decision: observation-first product (2026-12-17)

**Status:** accepted
**Supersedes:** expected-outcome authoring; outcome grading; the Agent Readiness Score, failure taxonomy, and recommendations engine as near-term scope
**Canceled tickets:** PRO-74, PRO-75, PRO-76, PRO-77
**Re-scoped epic:** PRO-70 — now "Agent activity evidence: record and present what agents did"

---

## Decision

The product no longer asserts expected outcomes and no longer grades a run pass/fail. It records what the agent actually did and presents that to the user.

A run's result becomes an **execution outcome** — completed, failed, timed out, or cancelled — plus whatever activity was observed. It is not a verdict on whether the integration worked.

Authoring deterministic expectations is too complex for the current stage: it needs a persistence and loading path for user definitions, a versioning model, path/marker matching semantics, and a classification scheme that distinguishes a wrong expectation from a wrong API. None of that exists, and the user-facing value does not depend on it.

## Why this is affordable

The expensive half is already built:

- **PRO-72** records target-API traffic at the egress gateway: method, path, status, duration, capped and redacted request/response snippets, `target_api` vs `model_provider` vs `external` classification, per-category caps and drop counts.
- **PRO-73** assembles that truthfully into `observedEvidence` while the sandbox is alive, with artifact diagnostics.
- **PRO-47** sanitizes evidence and artifacts through a redacting gate.
- Dispatch, leases, attempts, sandbox lifecycle, credential injection, and R2 artifact storage all remain.

So "what did the agent do" is a read-and-render feature over data we already persist.

## What changes

| Area                               | Before                                               | After                                                                                           |
| ---------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Run result                         | `graderStatus` pass/partial/fail + `failureCategory` | execution outcome only; grader fields stop being written                                        |
| Task definition                    | requires non-empty `expectedOutcomes[]`              | no expectations; `instructionsTemplate`, `setupCommands`, `testCommands`, `fixturePaths` remain |
| Authoring                          | design explored for user-authored outcomes           | out of scope                                                                                    |
| Score / taxonomy / recommendations | planned                                              | out of scope for now                                                                            |
| Dashboard                          | graded results                                       | run activity timeline + evidence references                                                     |

`graderStatus`, `graderExplanation`, and `failureCategory` stay in the persisted shape and remain readable for historical rows, but new attempts leave them null. Do not delete the columns.

## What stays (do not rebuild)

- `ObservedApiInteraction` in `packages/shared/src/evidence/evaluation_observed_evidence.ts` — the basis of the evidence product.
- Egress recording, redaction, artifact storage, `readEgressRecords` drain.
- `observedEvidence` on `EvaluationRunAttemptResult`.
- The dispatch/queue/lease/attempt model.
- `TASK.md` rendering and sandbox materialization.

## What is now dead code (remove in the migration)

- `expectedOutcomes` and the three outcome types in `packages/shared/src/task/evaluation_task_definition.ts`, with their validation/normalization branches and fixtures.
- `packages/graders` — `Grader`, `GraderInput`, `GraderResult`, `GraderEvidence`, `classifyAgentRunFailure`, `mapResolvedInputsToGraderInput`. Keep `FailureCategory` only if the execution path still needs it; otherwise delete.
- `apps/worker/src/catalog/builtin_hello_world_grader.ts`, and grader registration in `apps/worker/src/catalog/index.ts`.
- `grader` pins in the evaluation snapshot (`EvaluationTaskSnapshot.grader`, `graderIds` on task definitions), and the `unknown_grader` / `grader_pin_mismatch` specification checks.
- The orchestrator's grading stage and `buildGradedResult` (`apps/worker/src/run/orchestrator.ts:604–639`, `:997–1017`).

## Migration plan (ordered)

1. **Orchestrator: evidence finalization replaces grading.** After evidence collection, build the attempt result from the agent result and any infrastructure failure. No grader call, no verdict. Keep the `grading` phase name or rename it to `collecting_evidence`; do not leave an empty stage.
2. **Contracts: remove expectations.** Delete `expectedOutcomes` and the outcome union; update `validate*`/`normalize*`/`serialize*` and every fixture that carries them.
3. **Grader package removal.** Delete `packages/graders` (or reduce it to shared failure-category types if still referenced) and remove it from workspace deps and lint/typecheck configs.
4. **Snapshot and specification.** Drop grader pins from new snapshots; keep reading old snapshots that contain them (ignore the field). Remove grader pin verification from `specification.ts`.
5. **Worker catalog cleanup.** Delete the hello-world grader, placeholder task definitions, and grader registry; keep the harness registry.
6. **Dashboard.** Replace graded result presentation with the activity timeline. Status badges become execution states, never pass/fail.
7. **Tests.** Update orchestrator, specification, catalog, redaction, and shared contract tests; delete grader tests.

Each step must leave `pnpm lint`, `pnpm typecheck`, and the touched suites green. Steps 1–2 break consumers, so they land together.

## Consequences and risks

- **The product claim narrows.** From "did agents succeed with your API?" to "here is what agents did with your API". No cross-agent comparison, no regression detection, no score trend. The brief's MVP success criteria (§32) no longer apply as written.
- **No comparison means no leaderboard, no score-by-agent.** Anything that ranked agents depended on grading.
- **Historical rows are mixed.** Some attempt results carry grader verdicts, new ones do not. Any UI must handle both without implying the old verdicts are current.
- **Observability without judgement can still be valuable**: which endpoints agents found, which they never called, which statuses they hit, where they went for docs, what they created. That is a defensible product, just a different one.
- **The epic's remaining value is the viewer**, which is not yet built. Canceling the tickets does not by itself deliver anything user-visible.

## Open questions

- Does the run list show a status at all, or only "completed / failed / timed out" execution states?
- Should a run with a failed agent still present partial activity (API calls made before failure)? Recommended: yes — that is often the most useful evidence.
- Do we keep `fixturePaths` as artifact-collection paths after expectations are gone? Recommended: yes, renamed to make its collect-only meaning explicit.
- When expectations return later, do they reuse the PRO-71 contracts from git history, or is the model redesigned? Recommended: redesign against real usage of the viewer.
