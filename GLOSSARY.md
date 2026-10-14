# API Agent Inspector

Measures whether autonomous coding agents can discover, integrate, test, and use an API to build a real working solution. A control plane records evaluations; an execution plane runs each attempt in an isolated sandbox and records the outcome and its evidence.

## Language

**Evaluation**:
A single API-readiness request: one API, a set of agents, and a set of tasks, all pinned to immutable versions.
_Avoid_: benchmark, test run

**Evaluation run**:
One agent working on one task within an evaluation, tracked from dispatch to a terminal outcome.
_Avoid_: job, execution

**Run attempt**:
A numbered try at an evaluation run. A run that is retried produces further attempts, each under its own lease.
_Avoid_: retry, execution

**Run execution**:
The worker capability that turns dispatched evaluation-run messages into executed, recorded attempts — consuming the queue, recovering expired runs, and releasing resources.
_Avoid_: run service, orchestrator
