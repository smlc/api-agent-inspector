# API Agent Readiness --- UI Specification

## Purpose

Build a web application that helps API platforms understand how usable
and reliable their APIs are for coding agents and AI agents.

The main product object is an **API**. Evaluations measure the API's
readiness, identify failures, and produce concrete recommendations and
tasks to improve it.

The UI should make the following questions easy to answer:

1.  Which APIs do I manage?
2.  How ready is each API for agents?
3.  What changed over time?
4.  What failed during evaluations?
5.  What should I fix next?
6.  How can I inspect the evidence behind a score?

------------------------------------------------------------------------

# 1. Application Structure

The application has a persistent application shell with:

-   A left navigation sidebar on desktop.
-   A top bar containing global actions.
-   A main content area.
-   Responsive mobile navigation.

## Main navigation

The sidebar should contain:

-   Overview
-   APIs
-   Evaluations
-   Tasks
-   Agents
-   Settings

The currently selected section must be visually clear.

The sidebar should also provide:

-   Product or workspace identity.
-   A way to switch workspace or organization.
-   User profile access.
-   A primary action for starting a new evaluation.

On mobile:

-   Hide the desktop sidebar.
-   Show a compact top bar.
-   Provide a menu button that opens the navigation.
-   Keep the primary action accessible.

------------------------------------------------------------------------

# 2. Overview / Home Dashboard

## Goal

The Overview screen gives the user a quick understanding of the overall
state of their API portfolio.

It should answer:

-   How many APIs are being monitored?
-   What is the overall agent readiness?
-   How many evaluations have run?
-   What needs attention now?
-   Is readiness improving or declining?

## Header area

At the top of the page:

-   A greeting or workspace title.
-   A short explanation of the current view.
-   A primary "New evaluation" action.
-   Optional secondary actions such as filtering by time period or API.

The header should not be overloaded.

## KPI summary

Show a row of summary cards containing:

### Agent readiness

-   Overall readiness score, such as `78/100`.
-   A short label explaining the score.
-   A trend indicator compared with the previous period.
-   Optional small supporting text such as the number of APIs included.

### Evaluations

-   Number of evaluations performed.
-   Trend or comparison with the previous period.
-   Optional indication of evaluations currently running.

### APIs monitored

-   Number of APIs connected.
-   Number of APIs with recent evaluation data.
-   Optional warning if an API has not been evaluated recently.

The cards should be clickable when there is a meaningful destination.

## Readiness trend

Include a time-series chart showing readiness over time.

The chart should support:

-   Overall readiness over time.
-   A selectable time range.
-   Hover or click details for individual points.
-   Optional filtering by API.
-   A clear empty state when there is not enough historical data.

The chart should help the user understand whether the product is
improving, stagnating, or regressing.

## APIs section

Show a table or list titled "Your APIs".

Each API row should contain:

-   API icon or avatar.
-   API name.
-   Short description or category.
-   Current readiness score.
-   Readiness trend.
-   Last evaluation date.
-   Number of evaluations.
-   Current status.
-   Navigation to the API detail screen.

Example API entries:

-   Acme Payments
-   Acme Communications

The whole row or API name should open the API detail screen.

The table should support:

-   Sorting by score, name, or last evaluation.
-   Filtering by status.
-   Search when the number of APIs grows.
-   A useful empty state for users without APIs.

## Recent evaluations

Show a compact list or table of recent evaluations.

Each evaluation should display:

-   Evaluation name or identifier.
-   API evaluated.
-   Status.
-   Score.
-   Date and time.
-   Duration, if available.
-   Number of tasks executed.
-   Link to evaluation details.

Possible statuses:

-   Running
-   Completed
-   Failed
-   Cancelled
-   Queued

Clicking an evaluation opens its detailed evaluation view.

## Issues to fix

Show a prioritized list of current issues detected across APIs.

Each issue should contain:

-   Short issue title.
-   API name.
-   Severity or priority.
-   Brief explanation.
-   Related task or evaluation.
-   Suggested next action.
-   Link to the relevant API, task, or evidence.

Examples of issue types:

-   Missing pagination information.
-   Ambiguous error responses.
-   Missing authentication documentation.
-   Inconsistent schema naming.
-   Tool operation is not safely retryable.
-   Required parameter is not clearly documented.
-   API response does not contain enough context for an agent.

The issue list should make the next action obvious.

------------------------------------------------------------------------

# 3. APIs Screen

## Goal

The APIs screen is the central inventory of all APIs connected to the
workspace.

## Header

Include:

-   Page title: APIs.
-   Short description.
-   Search field.
-   Filters.
-   "Add API" or "Connect API" action.
-   Optional "New evaluation" action.

## API list

Display APIs in a table or card list.

Each API should include:

-   Name and icon.
-   Description.
-   Version.
-   Base URL or environment label, when appropriate.
-   Readiness score.
-   Last evaluation.
-   Number of tasks.
-   Number of evaluations.
-   Connection status.
-   Actions menu.

Actions may include:

-   Open API.
-   Run evaluation.
-   Edit configuration.
-   View tasks.
-   Archive or disconnect API.

## Empty state

When no APIs exist, explain:

-   Why connecting an API is necessary.
-   What the user can do after connecting it.
-   A clear action to connect the first API.

------------------------------------------------------------------------

# 4. API Detail Screen

## Goal

The API detail screen is the main workspace for understanding and
improving one API.

The API is the primary object. Evaluations, tasks, failures,
recommendations, and configuration are all viewed in relation to this
API.

## API header / hero

At the top of the screen, show:

-   Back navigation to the APIs list.
-   API icon.
-   API name.
-   API description.
-   API version.
-   Environment or connection status.
-   Last evaluated timestamp.
-   Number of evaluations.
-   Number of benchmark tasks.
-   Number of connected agents, if relevant.
-   Primary action: "Run evaluation".
-   Secondary actions such as configuration or edit.

The header should establish the identity and current state of the API
immediately.

## API tabs

Use tabs to organize the API workspace:

1.  Overview
2.  Evaluations
3.  Tasks
4.  Failures
5.  Recommendations
6.  Configuration

The selected tab should remain clear and should be reflected in the URL
or application state where possible.

------------------------------------------------------------------------

# 5. API Detail --- Overview Tab

## Goal

The Overview tab explains the current readiness of the selected API.

It should answer:

-   What is the current readiness score?
-   Why is the score at this level?
-   What dimensions are strong or weak?
-   What was the latest evaluation?
-   What should be fixed first?

## Readiness score panel

Show a prominent score component containing:

-   Current readiness score, for example `78/100`.
-   A clear status label.
-   Change since the previous evaluation.
-   Date of the latest evaluation.
-   Number of tasks used to calculate the score.
-   Link to the latest evaluation.

The score must not be presented without explanation.

Provide a way to inspect the score breakdown.

## Readiness dimensions

Show the score broken down into meaningful dimensions.

Possible dimensions:

-   Discoverability
-   Documentation quality
-   Schema clarity
-   Authentication clarity
-   Error handling
-   Pagination and filtering
-   Consistency
-   Agent task success
-   Safety and retryability

Each dimension should show:

-   Dimension name.
-   Score or status.
-   Short explanation.
-   Trend, if available.
-   Link to related failures or recommendations.

The dimensions should help the user understand why the overall score
changed.

## Latest evaluation

Show a compact summary of the latest evaluation:

-   Evaluation name or ID.
-   Status.
-   Score.
-   Number of tasks.
-   Passed tasks.
-   Failed tasks.
-   Duration.
-   Start time and completion time.
-   Link to open the full evaluation.

## Evaluation history

Show recent evaluations for this API.

Each row should contain:

-   Date.
-   Evaluation name.
-   Status.
-   Score.
-   Passed and failed task counts.
-   Duration.
-   Link to details.

The user should be able to compare evaluations over time.

## Top issues

Show the most important issues affecting this API.

Each issue should include:

-   Severity.
-   Issue title.
-   Explanation.
-   Evidence or affected endpoint.
-   Suggested fix.
-   Link to the relevant task or recommendation.

------------------------------------------------------------------------

# 6. API Detail --- Evaluations Tab

## Goal

The Evaluations tab provides the complete evaluation history for the
selected API.

## Main content

Include:

-   Evaluation history table.
-   Filters by status, score range, date, and evaluation type.
-   Search by evaluation name or ID.
-   "Run evaluation" action.

## Evaluation row

Each row should show:

-   Evaluation name or ID.
-   Status.
-   Score.
-   Number of tasks.
-   Passed tasks.
-   Failed tasks.
-   Duration.
-   Created date.
-   Completed date.
-   Actions.

Clicking a row opens the evaluation detail screen.

## Evaluation detail entry point

The UI should make it easy to move from an evaluation summary to:

-   Individual task results.
-   Failure evidence.
-   Score calculation.
-   Recommendations.
-   Raw requests and responses.
-   Logs or traces, if available.

------------------------------------------------------------------------

# 7. API Detail --- Tasks Tab

## Goal

The Tasks tab shows the benchmark tasks used to evaluate the API.

A task represents a realistic action a coding agent or AI agent may need
to perform using the API.

## Task list

Each task should contain:

-   Task name.
-   Short description.
-   Category.
-   Difficulty.
-   Status.
-   Latest result.
-   Success rate over time.
-   Last evaluated date.
-   Related endpoints or operations.
-   Link to task details.

Possible task categories:

-   Authentication
-   Resource creation
-   Resource retrieval
-   Resource update
-   Resource deletion
-   Search
-   Pagination
-   Filtering
-   Error recovery
-   Multi-step workflows

## Task states

Possible states include:

-   Passing
-   Failing
-   Flaky
-   Not evaluated
-   Blocked
-   Deprecated

## Task actions

Allow the user to:

-   Open task details.
-   Run a task.
-   Include or exclude a task from evaluations.
-   Edit task instructions.
-   Inspect failures.
-   View historical results.

------------------------------------------------------------------------

# 8. API Detail --- Failures Tab

## Goal

The Failures tab organizes evaluation failures so the user can
understand what went wrong.

## Failure overview

Show summary information such as:

-   Total failures.
-   New failures since the previous evaluation.
-   Regressions.
-   Flaky failures.
-   Failures by category.
-   Failures by severity.

## Failure list

Each failure should include:

-   Short failure title.
-   Related task.
-   Related endpoint or operation.
-   Failure category.
-   Severity.
-   First seen date.
-   Last seen date.
-   Number of occurrences.
-   Current status.
-   Link to evidence.

Possible failure categories:

-   Documentation
-   Schema
-   Authentication
-   Validation
-   Error handling
-   Pagination
-   State management
-   Tool execution
-   Agent planning
-   Runtime or infrastructure

## Failure detail

When opening a failure, show:

-   What the agent attempted.
-   Expected behavior.
-   Actual behavior.
-   Relevant API request.
-   Relevant API response.
-   Error message.
-   Task instructions.
-   Evaluation context.
-   Why this matters for agent usability.
-   Suggested remediation.
-   Related recommendations.

The evidence should be inspectable and understandable without requiring
the user to infer the problem.

------------------------------------------------------------------------

# 9. API Detail --- Recommendations Tab

## Goal

The Recommendations tab converts evaluation findings into concrete
improvements.

## Recommendation list

Each recommendation should contain:

-   Recommendation title.
-   Problem explanation.
-   Why it matters for agents.
-   Affected API area or endpoint.
-   Priority.
-   Estimated effort, if available.
-   Related failures.
-   Suggested implementation.
-   Status.

Possible statuses:

-   Open
-   In progress
-   Resolved
-   Dismissed
-   Not applicable

## Recommendation detail

Show:

-   Problem.
-   Evidence.
-   Impact on readiness.
-   Proposed solution.
-   Example of the desired API behavior or documentation.
-   Related tasks and failures.
-   Ability to mark as in progress or resolved.
-   Ability to create a task or issue.

The UI should emphasize actionable remediation rather than generic
advice.

------------------------------------------------------------------------

# 10. API Detail --- Configuration Tab

## Goal

The Configuration tab allows the user to manage how the API is evaluated
and connected.

## Configuration sections

### API connection

Include fields for:

-   API name.
-   Description.
-   Base URL.
-   Environment.
-   API version.
-   Connection status.

### Authentication

Include configuration for:

-   Authentication type.
-   Required credentials or secrets.
-   Authentication instructions.
-   Test connection action.

Sensitive values should be masked and should never be exposed
unnecessarily.

### Evaluation settings

Include:

-   Default evaluation suite.
-   Enabled tasks.
-   Evaluation frequency, if supported.
-   Environment used for evaluations.
-   Timeout settings.
-   Retry settings.
-   Agent configuration.

### Actions

Provide actions such as:

-   Save changes.
-   Test connection.
-   Run evaluation.
-   Disconnect API.
-   Archive API.

The configuration screen should clearly distinguish editable settings
from read-only information.

------------------------------------------------------------------------

# 11. Evaluation Run Experience

This is a key future screen and should be designed as a first-class
workflow.

## Goal

The user should understand what is being evaluated, what is currently
running, and what the final result means.

## Evaluation setup

Before starting an evaluation, show:

-   API being evaluated.
-   API version and environment.
-   Evaluation suite.
-   Tasks included.
-   Agent configuration.
-   Expected duration, if available.
-   Confirmation action.

## Running state

During evaluation, show:

-   Overall progress.
-   Current task.
-   Completed tasks.
-   Running tasks.
-   Failed tasks.
-   Queued tasks.
-   Current duration.
-   Live event or activity feed.
-   Ability to inspect completed task results.

The interface should communicate progress clearly without overwhelming
the user.

## Evaluation result

After completion, show:

-   Final readiness score.
-   Score change from the previous evaluation.
-   Passed, failed, and skipped tasks.
-   Main score contributors.
-   Main regressions.
-   Most important failures.
-   Recommendations.
-   Link to detailed evidence.
-   Action to run again.

The result screen must answer:

> Why did the API receive this score?

The user should be able to navigate from the final score to the exact
tasks, failures, and evidence that contributed to it.

------------------------------------------------------------------------

# 12. Important Interaction Rules

## Navigation

-   API names open API detail.
-   Evaluation rows open evaluation detail.
-   Task rows open task detail.
-   Failure rows open failure detail.
-   Recommendations open recommendation detail.
-   Back navigation should preserve the previous list filters where
    possible.

## Actions

Primary actions should include:

-   New evaluation.
-   Connect API.
-   Run evaluation.
-   Test connection.
-   Create task.
-   Resolve recommendation.

Actions should provide clear feedback:

-   Loading state.
-   Success state.
-   Failure state.
-   Disabled state when prerequisites are missing.

## Empty states

Every major screen should have a useful empty state.

An empty state should explain:

-   What is missing.
-   Why it matters.
-   What the user can do next.
-   A direct action.

## Loading states

Use loading states for:

-   API lists.
-   Evaluation lists.
-   Score calculations.
-   Evaluation execution.
-   Task results.
-   Failure evidence.
-   Recommendations.

## Error states

Error states should explain:

-   What failed.
-   Whether the user can retry.
-   Whether the issue is related to the API connection, evaluation, or
    application.
-   What action can resolve the problem.

------------------------------------------------------------------------

# 13. Responsive Behavior

## Desktop

-   Persistent sidebar.
-   Multi-column dashboard layouts.
-   Tables with all important columns visible.
-   Detail pages can use two-column layouts.
-   Charts and score panels can appear side by side.

## Tablet

-   Sidebar may become collapsible.
-   Dashboard cards can wrap.
-   Detail panels should stack when necessary.
-   Tables may hide secondary columns.

## Mobile

-   Sidebar becomes a menu.
-   Dashboard cards stack vertically.
-   API header actions wrap or move into an overflow menu.
-   Tabs may become horizontally scrollable.
-   Tables become horizontally scrollable or convert into cards.
-   Primary actions remain easy to access.
-   Score and status information should appear before detailed content.
-   Avoid requiring horizontal page scrolling.

------------------------------------------------------------------------

# 14. Data and Component Relationships

The UI should reflect these relationships:

-   A workspace contains multiple APIs.
-   An API has many evaluations.
-   An evaluation contains many task results.
-   Tasks can produce failures.
-   Failures can generate recommendations.
-   Recommendations can be converted into actionable tasks.
-   An API has configuration and connection information.

The API detail screen is the main parent context for these objects.

The UI should preserve context when moving between:

-   API → evaluation
-   Evaluation → task result
-   Task result → failure
-   Failure → recommendation
-   Recommendation → task or API configuration

------------------------------------------------------------------------

# 15. Product Principles for the UI

1.  **The API is the central object.**\
    Evaluations, tasks, failures, and recommendations should always be
    connected to an API.

2.  **Scores require explanations.**\
    Never show a readiness score without a way to inspect its dimensions
    and evidence.

3.  **Failures must be actionable.**\
    The user should understand what failed and what to do next.

4.  **Evidence should be accessible.**\
    Users should be able to inspect requests, responses, task
    instructions, and evaluation context.

5.  **The next action should be obvious.**\
    Every major screen should guide the user toward an appropriate next
    step.

6.  **Progress and history matter.**\
    Users should be able to see whether readiness is improving or
    regressing.

7.  **Keep the hierarchy clear.**\
    Summary first, explanation second, detailed evidence third.

8.  **Support both portfolio and deep investigation workflows.**\
    The Overview screen is for monitoring many APIs. The API detail and
    evaluation screens are for investigation and improvement.

------------------------------------------------------------------------

# 16. Suggested Implementation Order

Build the UI in this order:

1.  Application shell and navigation.
2.  Overview dashboard.
3.  APIs list.
4.  API detail header and tab structure.
5.  API Overview tab.
6.  Evaluations list and evaluation detail.
7.  Tasks list and task detail.
8.  Failures list and failure detail.
9.  Recommendations list and detail.
10. Configuration.
11. Evaluation run workflow.
12. Responsive and empty/error/loading states.

The first usable version should make it possible to:

1.  View the API portfolio.
2.  Open an API.
3.  See its readiness score.
4.  Inspect recent evaluations.
5.  Inspect tasks and failures.
6.  Understand recommendations.
7.  Start a new evaluation.
