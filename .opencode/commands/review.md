---
description: Two-axis code review (Standards + Spec) of a branch/commit/diff, run on a named review model
---

Run a **two-axis code review** of `$1` using the `code-review` skill.

- **Fixed point:** `$1`. If empty, use the merge-base with `origin/main` (`git merge-base origin/main HEAD`). Confirm it resolves and the diff is non-empty before spawning anything.
- **Review model:** `$2`, an alias. Resolve it from the table below and echo the resolved id before spawning. Only call the model-listing tool when the alias is absent from the table or matches more than one entry.

  | alias                                              | model id                          |
  | -------------------------------------------------- | --------------------------------- |
  | `haiku`, `haiku 5.5`                               | `opencode-go/claude-haiku-5-5`    |
  | `deepseek`, `deepseek 4.1 flash`, `deepseek flash` | `opencode-go/deepseek-v4.1-flash` |
  | `glm`, `glm 5.3 flash`, `gml 5.3 flash`            | `opencode-go/glm-5.3-flash`       |

  If `$2` is empty, ask which alias to use.

Then:

1. Load `@code-review` and follow it — pin the spec source and the standards sources, and use **its** sub-agent briefs verbatim (including the smell baseline it requires you to pass through). Do not improvise a review method.
2. Spawn the Standards and Spec axes together as `general` foreground subagents on the resolved model.
3. Aggregate under `## Standards` and `## Spec`; do not merge or rerank, and end with the per-axis summary.
4. Record the merged findings on the branch's Linear issue and report the worst issue within each axis.
