---
name: "ceo"
description: "Split big work across helper agents: one orchestrator plans, cheaper workers run bounded slices in parallel, then each result is checked. Use when the user says split this up, delegate, run in parallel, or a task spans many files."
license: MIT
metadata:
  scope: structural
  category: agents
  reach: core
  distribution: portable
  job: leonidas
---

# Tiered Orchestration: Plan, Delegate, Review

Use a strong orchestrator to plan and review complex work. Lower-cost helper agents handle bounded pieces that benefit from parallel work or specialization.

## Use it when

- Work spans independent modules or has distinct research and implementation slices.
- Broad repository exploration would otherwise consume the main agent's context.
- A mechanical change can be isolated behind a clear interface and acceptance checks.
- Expected savings exceed the extra calls, coordination, and review.

Keep focused fixes, direct questions, tightly coupled sequences, and tasks with no useful child assignment in the current agent.

## Set the roles

- The current agent is the orchestrator. It cannot switch itself to a stronger model. Ask the user to pick a strong model before work that needs strong planning or review.
- The orchestrator owns planning, interface decisions, integration, final review, and the user-facing result.
- Pick each worker's model from the list your tool offers for helper agents. Match tool support, context size, reliability, quota, and cost to the slice.
- If the wanted worker model is missing, stop that branch and tell the user. Do not silently use a different model.

## Run the work

1. Identify independent slices and decisions that must stay with the orchestrator.
2. Write one brief per helper with target files, exclusions, acceptance checks, allowed verification, and return format.
3. Start each helper with the helper-agent tool your app gives you. Run independent slices at the same time and dependent work in order. If no such tool exists, do the slices yourself, one by one.
4. Use the smallest worker count that keeps useful parallelism.
5. Keep an id for every helper. Use it to check status or stop the helper.

## Review and deliver

Inspect each helper's exact diff and files. Check scope, contracts, edge cases, errors, and project rules. Run only the focused verification the user and the repository allow. Fix omissions and report checks that could not run.

For comparisons, record worker and orchestrator requests, actual model, token use, elapsed time, accepted diff, correction rounds, and human review time. A free model can have request caps and can add total effort through retries or review.

## Done when

- Each helper result was checked against its brief before you reply.
- The reply lists every task, its status, and each check that could not run.
