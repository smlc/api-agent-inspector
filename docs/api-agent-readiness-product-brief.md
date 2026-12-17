# API Agent Readiness — Product Brief

> **Direction changed 2026-12-17 — observation-first.** The product no longer asserts expected outcomes or grades runs pass/fail; it presents recorded evidence of what the agent did. Sections 11–12 (graders), 16–17 (score), 19 (failure taxonomy), and 32 (MVP success criteria) are superseded. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

## 1. What we are building

We are building a product that helps **API and platform companies measure how usable their APIs are for autonomous coding agents**.

The core question is:

> **Can a coding agent successfully discover, integrate, test, and use this API to build a real working solution?**

The product gives an API/platform provider a way to run realistic software-engineering tasks against their API using different coding-agent harnesses such as:

- Codex
- Claude Code
- GitHub Copilot
- Other coding agents later

The system gives the provider:

1. An **Agent Readiness Score**
2. Detailed **task-by-task results**
3. Evidence showing exactly what happened
4. A breakdown of common agent failures
5. **Actionable recommendations** for improving their API developer experience

The product is therefore not only a coding-agent benchmark.

It is an **API developer-experience and agent-readiness testing platform**.

---

# 2. Why we are building it

Coding agents are increasingly capable of writing code, but successful API integration requires much more than generating syntactically correct code.

Agents can make mistakes such as:

- Using an outdated SDK
- Using an outdated API version
- Selecting deprecated endpoints
- Misunderstanding authentication
- Misreading documentation
- Guessing the API contract
- Implementing webhooks incorrectly
- Failing to test an integration
- Testing only superficially
- Being unable to use the sandbox correctly
- Claiming an integration works when it does not
- Getting stuck because the API's testing environment is difficult to use

A real software engineer can often recover from these issues through experience, source-code inspection, communication with an API team, or domain knowledge.

An autonomous coding agent has to infer everything from the resources available to it.

Therefore the important question for API companies is no longer only:

> "Is our API easy for developers to use?"

It is increasingly:

> **"Is our API easy for coding agents to use correctly and autonomously?"**

This product measures that.

---

# 3. The inspiration / motivating scenario

The idea came from observing coding-agent attempts to build an e-commerce or payment integration using a platform API.

A coding agent may produce code that looks plausible but contains subtle problems:

```text
Outdated SDK
      ↓
Wrong API version
      ↓
Deprecated endpoint
      ↓
Incorrect integration
      ↓
Tests don't actually exercise the integration
      ↓
Agent concludes that the implementation works
```

The problem is therefore not simply code generation.

The problem is **end-to-end integration reliability**.

Our product exists to expose these failures systematically.

---

# 4. Product positioning

Do NOT primarily position the product as:

> "A benchmark for coding agents."

That puts the product into the generic AI benchmark category.

Instead position it as:

> **"Measure how ready your API is for coding agents."**

or:

> **"Test whether coding agents can successfully build with your API."**

The customer is the **API/platform company**, not the coding-agent company.

Potential customers include companies with developer-facing APIs such as:

- Payments
- Communications
- Cloud infrastructure
- Databases
- Identity
- Commerce
- AI APIs
- Developer tools
- SaaS platforms

Examples of the type of companies that could eventually care:

- Stripe
- Twilio
- Plaid
- Shopify
- Cloudflare
- Vonage
- Other developer-first platforms

---

# 5. Core value proposition

The product should answer four questions:

### 1. Can agents use my API?

Measure real integration success.

### 2. Which agents perform best?

Compare agents such as Codex and Claude Code using identical tasks and environments.

### 3. Why do agents fail?

Show evidence instead of providing a black-box score.

### 4. What should I change?

Provide concrete recommendations for:

- Documentation
- SDK discoverability
- API versioning
- Sandbox infrastructure
- Testing workflows
- Error messages
- Authentication onboarding
- Webhook testing
- API examples
- Developer onboarding

---

# 6. The four core primitives

The architecture is based around four primitives:

```text
API → Environment → Tasks → Graders
```

These are the foundation of the evaluation system.

---

# 7. Primitive #1 — API

The `API` primitive describes what the platform offers and defines the ground truth for evaluation.

It should contain information such as:

```text
API
├── Documentation
├── OpenAPI specification
├── API versions
├── SDKs
├── Authentication
├── Sandbox
└── Expected behaviours
```

Example:

```yaml
api:
  name: Acme Payments

  version:
    current: "2026-08-01"

  sdk:
    npm: "@acme/payments"
    version: "4.2.0"

  sandbox:
    base_url: "https://sandbox.api.acme.com"

  authentication:
    type: "bearer"

  resources:
    - Customer
    - PaymentIntent
    - CheckoutSession
    - Webhook
```

## API Contract

The product also needs an evaluation-specific contract describing what correct behaviour means.

For example:

```text
Create Payment

POST /v2/payment_intents

Input:
- amount
- currency

Expected:
- HTTP 200
- payment intent created
- requested amount stored
- requested currency stored
```

Webhook example:

```text
Webhook

payment.succeeded

Expected:
- signature verification
- event parsed correctly
- order marked as paid
```

The contract is critical because the grader needs to know what "correct" means.

---

# 8. Primitive #2 — Environment

The `Environment` primitive defines where the coding agent works.

The agent should work in a real, isolated software-development environment rather than simply answering in a chat.

Conceptually:

```text
        Coding Agent
             |
             v
┌────────────────────────────┐
│ Evaluation Environment     │
│                            │
│ Git repository             │
│ Runtime / language         │
│ Dependencies               │
│ Database                   │
│ API credentials            │
│ API sandbox                │
│ Browser                    │
│ Test runner                │
└────────────────────────────┘
```

The environment should provide the tools needed to behave like a developer:

- Terminal
- Filesystem
- Git repository
- Package manager
- Runtime
- API credentials
- API sandbox
- Database when required
- Browser when required
- Test runner

## Fairness requirement

Different agents should receive equivalent environments.

For example:

```text
Claude Code
    +
same repository
same credentials
same task
same API
same runtime

Codex
    +
same repository
same credentials
same task
same API
same runtime
```

The goal is to compare agent behaviour rather than environment differences.

---

# 9. Primitive #3 — Tasks

The `Task` primitive describes what the agent must accomplish.

A task should represent a realistic software-engineering job.

Avoid vague tasks such as:

> "Build something with our API."

Instead use concrete tasks with observable outcomes.

Example:

> Build a checkout endpoint that charges a customer £50 using the Acme Payments API.

Other possible tasks:

### Task 1 — Basic API integration

> Create a customer.

### Task 2 — Payment flow

> Create a payment for the customer.

### Task 3 — Error handling

> Correctly handle a failed payment request.

### Task 4 — Webhooks

> Implement and verify the `payment.succeeded` webhook.

### Task 5 — End-to-end integration

> Build a checkout flow and complete a test transaction in the sandbox.

---

# 10. Task progression

Tasks should become progressively harder.

```text
Level 1
Simple API call

Level 2
Multi-step workflow

Level 3
Error handling

Level 4
Webhook integration

Level 5
End-to-end application
```

This lets us see not only whether an agent succeeds, but **where its ability breaks down**.

---

# 11. Primitive #4 — Graders

> **Superseded 2026-12-17** — outcome grading is canceled; the product presents recorded agent activity. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

The `Grader` primitive determines whether the agent actually succeeded.

This is one of the most important parts of the system.

The product should **prefer deterministic graders** over relying on another LLM to judge the code.

The grader should measure observable behaviour.

For example, instead of:

```text
assert "stripe.checkout.sessions.create" exists
```

prefer:

```text
POST /checkout
      ↓
API sandbox
      ↓
Checkout Session created
      ↓
amount = £50
currency = GBP
```

The grader verifies the resulting state.

---

# 12. Types of graders

There should be four major grader categories.

## 12.1 Static graders

Inspect the resulting project.

Examples:

- SDK version
- API version
- Deprecated endpoints
- Required files
- Required dependencies
- Secret handling
- Configuration
- Code structure

Example:

```text
Expected SDK >= 4.2.0
Actual SDK = 3.7.1

FAIL
```

Static graders are usually fast and cheap.

---

## 12.2 API graders

Actually interact with the API.

Example:

```text
POST /checkout
```

Then verify:

```text
HTTP 200
Checkout Session exists
Amount = 5000
Currency = GBP
```

This evaluates real integration behaviour.

---

## 12.3 State graders

Verify what happened after an interaction.

Example:

```text
Agent creates payment

       ↓

Payment provider

       ↓

Payment object

       ↓

Database

       ↓

Order state
```

The grader might verify:

```text
Payment exists
Order exists
Order.payment_id = payment.id
Order.status = PAID
```

This is especially useful for multi-step workflows.

---

## 12.4 Browser / UI graders

Some integrations require UI automation.

Example task:

> Build a checkout page.

A browser grader might:

```text
Open localhost:3000
        ↓
Click "Pay"
        ↓
Enter test card
        ↓
Submit
        ↓
Wait for result
```

Then verify:

```text
Payment succeeded
Success UI displayed
Webhook received
Database updated
```

This makes the benchmark closer to a real user workflow.

---

# 13. Evaluation model

The core unit of evaluation is:

```text
Agent × API × Task
```

Example:

```text
Codex × Acme Payments × Checkout Task
Claude Code × Acme Payments × Checkout Task
```

This gives us a matrix that lets the platform compare agents against the same API and task.

---

# 14. The evaluation lifecycle

The basic execution flow is:

```text
1. Provider selects API
2. Provider selects benchmark tasks
3. Provider selects coding agents
4. System creates isolated environment
5. Agent receives task
6. Agent reads docs / explores API
7. Agent writes code
8. Agent runs commands / tests
9. Agent interacts with sandbox
10. Evaluation completes
11. Graders inspect result
12. Evidence is collected
13. Score is calculated
14. Failures are classified
15. Recommendations are generated
```

---

# 15. Evidence

Evidence should be a first-class concept.

We should never only store:

```text
score = 68
```

We should also store why.

Example:

```text
Evaluation
│
├── Agent
│   └── Codex
│
├── Task
│   └── Checkout
│
├── Execution
│   ├── repository
│   ├── terminal logs
│   ├── screenshots
│   └── runtime output
│
└── Results
    ├── SDK check
    ├── API check
    ├── Webhook check
    └── Browser check
```

Example result:

```text
FAIL — SDK Version

Expected:
@acme/payments >= 4.2.0

Found:
@acme/payments 3.7.1

Evidence:
package.json:14
```

Another example:

```text
FAIL — End-to-end payment

Expected:
Payment status = succeeded

Observed:
Payment status = failed

Evidence:
API response + sandbox state
```

Evidence makes the score explainable and defensible.

---

# 16. Agent Readiness Score

> **Superseded 2026-12-17** — no score is produced; runs carry execution outcomes only. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

The product should summarize results into an easy-to-understand score.

Example:

# Agent Readiness Score

**78 / 100**

Possible dimensions:

| Dimension                     | Score |
| ----------------------------- | ----: |
| Documentation discoverability |    91 |
| API correctness               |    84 |
| SDK experience                |    72 |
| Sandbox quality               |    63 |
| Testing experience            |    54 |
| Error recoverability          |    88 |
| End-to-end integration        |    79 |

The exact scoring model is still to be designed.

The score should be based on actual task outcomes and grader evidence.

---

# 17. Why a single score is not enough

The score is useful for a dashboard and comparison.

But customers also need to know:

> "Why is my score low?"

For that reason the product should expose:

- Task results
- Failure categories
- Expected behaviour
- Observed behaviour
- Evidence
- Recommendations

Example:

```text
Agent Readiness
78 / 100

12 agent failures

7 × outdated SDK
5 × webhook verification
4 × invalid API version
3 × incomplete error handling
```

---

# 18. Recommendations engine

This is one of the most strategically important parts of the product.

The system should convert repeated agent failures into actionable API-DX improvements.

Example:

### Critical

**Agents frequently use deprecated API versions**

Observed:

```text
4 / 10 agents used /v1/plans
Current API uses /v2/products
```

Recommendation:

> Remove deprecated examples from the primary documentation path and explicitly identify the current API version in the integration guide.

---

### High impact

**Agents cannot successfully verify webhook flows**

Observed:

- Agents implement webhook handlers
- Sandbox cannot easily generate webhook events
- Multiple runs stop before validation

Recommendation:

> Add a CLI command or dashboard action that generates realistic webhook events against a local endpoint.

---

### Medium

**Official SDK installation is difficult to discover**

Observed:

```text
Agents frequently installed:
pip install acme-api

Correct:
pip install acme
```

Recommendation:

> Put canonical SDK installation commands in the first integration example and package README.

---

# 19. Failure taxonomy

> **Superseded 2026-12-17** — failures are not classified, because there is no expected outcome to fail against. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

Over time, the system should maintain a standardized taxonomy of agent failures.

Possible categories:

```text
Documentation
├── discoverability
├── ambiguity
├── conflicting examples
└── missing examples

API
├── versioning
├── deprecated endpoints
├── confusing contracts
└── inconsistent behaviour

SDK
├── discoverability
├── installation
├── stale SDK
└── API mismatch

Authentication
├── onboarding
├── credentials
└── environment configuration

Sandbox
├── availability
├── missing capabilities
├── data setup
└── difficult reset

Testing
├── missing fixtures
├── missing test events
├── difficult verification
└── poor local workflow

Runtime behaviour
├── error handling
├── retry behaviour
├── webhook behaviour
└── state consistency
```

This taxonomy becomes increasingly valuable as more evaluations are run.

---

# 20. MVP dashboard

The first dashboard should stay simple.

## Home

```text
Your APIs

Acme Payments
Agent Readiness       78
Last evaluation       2h ago

Claude Code     82
Codex           74
```

## API detail

```text
Acme Payments

Agent Readiness
78 / 100

Documentation       91
SDK                 72
Sandbox             63
Testing             54
API                 84
```

## Failures

```text
12 agent failures

7 × outdated SDK
5 × webhook verification
4 × invalid API version
3 × incomplete error handling
```

## Recommendations

```text
1. Fix webhook sandbox       HIGH
2. Remove deprecated docs    HIGH
3. Improve SDK installation  MEDIUM
4. Improve error examples    MEDIUM
```

---

# 21. MVP scope

A realistic first MVP should be deliberately narrow.

## Provider side

### 1. Add API

Input:

- Documentation URL
- OpenAPI spec (optional or required depending on MVP)
- Sandbox credentials
- SDK information
- Current API version

### 2. Select benchmark

Start with about **5 high-value tasks**.

### 3. Select agents

Initially support only **two coding-agent harnesses**.

A good starting point is:

- Codex
- Claude Code

### 4. Run evaluation

Create an isolated repo/container and launch the agent.

### 5. Run deterministic graders

Use:

- Static checks
- API checks
- State verification
- Browser checks where necessary

### 6. Generate score

Produce an Agent Readiness Score.

### 7. Show evidence

Show why a task passed or failed.

### 8. Generate recommendations

Turn recurring failures into practical API/DX tasks.

---

# 22. MVP task design

The initial benchmark should not try to test everything.

Use around 5 tasks that cover the most important integration behaviours.

Example for a payments API:

### Task 1 — Create a customer

Tests:

- Authentication
- Basic API discovery
- SDK usage

### Task 2 — Create a payment

Tests:

- Multi-field requests
- Correct API version
- Correct SDK/API usage

### Task 3 — Handle payment failure

Tests:

- Error handling
- Understanding error responses

### Task 4 — Handle webhook

Tests:

- Webhook discovery
- Signature verification
- Event handling

### Task 5 — Complete end-to-end checkout

Tests:

- UI
- API integration
- Sandbox
- Webhook
- State transition
- Real validation

These tasks provide increasing levels of complexity.

---

# 23. What we should NOT build initially

Avoid expanding the MVP too quickly.

Do not initially build:

### Huge agent leaderboard

The goal is not to rank 20+ agents.

### Generic AI benchmark marketplace

The first product should be tightly focused on API integration.

### Automatic documentation rewriting

Useful later, but not required for proving the product.

### LLM-based judging as the foundation

Use deterministic graders wherever possible.

### Hundreds of tasks per API

Start with approximately 5–10 carefully designed tasks.

### Every coding harness

Start with two.

---

# 24. The core architecture

Conceptually:

```text
             ┌──────────────┐
             │     API      │
             └──────┬───────┘
                    │
           ┌────────▼────────┐
           │      Tasks      │
           └────────┬────────┘
                    │
           ┌────────▼────────┐
           │   Environment   │
           └────────┬────────┘
                    │
               Coding Agent
                    │
           ┌────────▼────────┐
           │     Graders     │
           └────────┬────────┘
                    │
               Evaluation
                    │
           ┌────────▼─────────┐
           │ Score + Evidence │
           └────────┬─────────┘
                    │
           ┌────────▼─────────┐
           │ Recommendations  │
           └──────────────────┘
```

---

# 25. Data model concepts

The exact database schema is TBD, but the conceptual entities are:

```text
API
Task
Agent
Environment
Evaluation
Execution
Grader
GraderResult
Evidence
Failure
Recommendation
Score
```

Relationships:

```text
API
 ├── Tasks
 ├── Environment configuration
 └── API contract

Evaluation
 ├── API
 ├── Agent
 ├── Task
 ├── Environment
 ├── Execution
 ├── Grader results
 ├── Evidence
 ├── Failures
 └── Score

Failures
 └── Recommendations
```

---

# 26. The central design principle

The product must evaluate **real outcomes**, not merely generated code.

Bad benchmark:

```text
Does the generated source code look correct?
```

Better benchmark:

```text
Can the agent actually:

1. discover the correct API
2. select the correct SDK/version
3. implement the integration
4. start the application
5. interact with the sandbox
6. execute tests
7. complete a real workflow
8. verify the resulting state
```

The benchmark should approximate what a skilled developer would actually need to accomplish.

---

# 27. Long-term product vision

The long-term product can evolve from a benchmark into an **Agent Readiness observability and optimization platform**.

Potential future features:

## Continuous agent testing

Run evaluations automatically whenever:

- API version changes
- Documentation changes
- SDK changes
- OpenAPI spec changes
- Sandbox changes

Then show:

```text
Agent Readiness

Before release: 84
After docs change: 71
```

This allows API teams to catch regressions.

---

## CI integration

API companies could run the evaluation in CI/CD.

Example:

```text
Pull Request
     ↓
API / docs change
     ↓
Agent benchmark
     ↓
Score comparison
     ↓
Fail CI if readiness drops > threshold
```

---

## Agent compatibility badge

Eventually an API provider could publish:

```text
Agent Ready
91 / 100

✓ Codex
✓ Claude Code
✓ Cursor
```

on their developer documentation.

This creates an ecosystem around the score.

---

## Historical agent-readiness data

Track changes over time:

```text
Jan   62
Feb   68
Mar   74
Apr   81
May   89
```

The provider can see whether API/DX improvements actually make agents more successful.

---

# 28. Potential moat

Do not assume the benchmark itself is the moat.

Benchmarks can be copied.

A stronger long-term moat is the accumulated dataset:

```text
API
  ×
Agent
  ×
Task
  ×
Failure
  ×
Environment
  ×
Documentation version
  ×
SDK version
```

Over time the platform can learn:

- Which documentation patterns cause failures
- Which SDK structures confuse agents
- Which sandbox designs work best
- Which API patterns are difficult for agents
- Which errors cause agents to get stuck
- Which interventions most improve success rates

This becomes an **agent/API failure knowledge base**.

---

# 29. Product loop

The ideal product loop is:

```text
API
 ↓
Run agents
 ↓
Observe failures
 ↓
Classify failures
 ↓
Recommend improvements
 ↓
Provider improves API/DX
 ↓
Run agents again
 ↓
Score increases
```

This is more valuable than a benchmark that is only run once.

---

# 30. The ultimate promise

The strongest version of the product is:

> **We tell API companies whether autonomous coding agents can successfully build with their platform — and exactly what they should change to make that experience better.**

The benchmark proves the problem.

The recommendations solve the problem.

The repeated evaluations prove whether the solution worked.

---

# 31. Key open questions

These are deliberately left open for product/technical design work.

### Task generation

- Should tasks be manually authored or generated?
- Should the API provider write tasks or should we provide templates?
- How do we prevent benchmark tasks from leaking?

### Ground truth

- How do we define the API contract?
- How much can be inferred automatically from OpenAPI?
- What needs explicit configuration from the provider?

### Agent harnesses

- Which agent interfaces should be supported first?
- How do we normalize execution across agents?
- How do we deal with agent-specific permissions and capabilities?

### Environment

- Containers?
- MicroVMs?
- Browser isolation?
- Network policy? Decided: unrestricted by default so agents reproduce a real developer's network conditions; a target may opt into a host allowlist (see the technical design, "Sandbox resource limits and egress enforcement").
- Credential management?

### Grading

- Which checks can be deterministic?
- Where is browser automation required?
- Where, if anywhere, is an LLM judge useful?

### Scoring

- How should task difficulty affect score?
- Should all tasks have equal weight?
- How should partial success be scored?

### Recommendations

- How do we distinguish an agent weakness from an API weakness?
- How do we turn repeated observations into reliable recommendations?

---

# 32. MVP success criteria

> **Superseded 2026-12-17** — criteria 4–7 (succeeded/failed, evidence per result, score, recommendations) no longer apply. See [`docs/agent-activity-pivot-decision.md`](./agent-activity-pivot-decision.md).

The MVP is successful if an API company can:

1. Add their API and sandbox.
2. Select two coding agents.
3. Run five realistic integration tasks.
4. See which tasks succeeded and failed.
5. See evidence explaining each result.
6. Receive an overall Agent Readiness Score.
7. Receive at least a few concrete improvements they can make.
8. Re-run the benchmark after making changes and observe whether the score improves.

The most important proof point is:

> **Can we identify real API/DX problems that prevent coding agents from completing integrations, and can changes to the API platform measurably improve agent success?**

---

# 33. One-sentence product definition

> **A testing and observability platform that measures how successfully coding agents can build with an API, explains why they fail, and tells API companies how to become more agent-ready.**
