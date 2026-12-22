---
name: "clarify-request"
description: "Turn a vague request into a clear one: research the codebase and docs first, ask 1 to 3 multiple-choice questions grounded in the findings, then carry out the chosen option. Use when a request has no target, an unclear scope or no success criteria. Not for writing or grading a prompt."
metadata:
  job: plan
  scope: structural
  category: agents
  reach: aios
  distribution: portable
license: MIT
---

# Clarify Request

A vague request wastes a run. Research first, ask few questions, then do the work as if the request had been clear. Formerly the Clarify branch of `prompt-composer` and the `prompt-improver` skill.

Use it when the request has a missing target, an unclear scope or unclear criteria. A clear request needs no questions: do the work. To write, audit or grade a prompt for another agent, use [`prompt-composer`](../prompt-composer/SKILL.md).

1. **Research first.** Read the conversation history, the codebase and the docs before you ask anything. Base every option on a real finding.
2. **Options.** Write 1 to 3 multiple-choice questions grounded in the findings. Mark one option "(Recommended)" with its technical reason. Ask no open-ended or yes/no question.
3. **Ask, then execute.** Ask with the structured question tool. Then carry out the original intent with the chosen options, as if it had been specified clearly. Check the result with tests or diagnostics.

Full steps: [workflow](references/workflow.md). More: [question patterns](references/question-patterns.md), [research strategies](references/research-strategies.md), [examples](references/examples.md).

## Done when

1. No question asked could have been answered by the research.
2. Each question has 2 to 4 options and one "(Recommended)" option with its reason.
3. The chosen options are carried out and checked with a test or a diagnostic.
