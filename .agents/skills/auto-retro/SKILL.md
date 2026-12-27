---
name: auto-retro
description: "Run a retro on a finished chat, then fix and commit the safe findings. Use when the user says auto retro, or retro and apply the fixes."
license: MIT
metadata:
  scope: structural
  category: flow
  reach: core
  distribution: portable
  job: build
---

# Auto Retro

The app sends `/auto-retro` before it archives a big chat. Nobody watches this turn: ask no questions, and finish in this turn.

`retro` finds the improvements. This skill applies them. Load `retro`, follow its steps 1 to 3, then replace its step 4 with the steps below. If the project has its own auto-retro rules, those rules replace these steps.

## Steps

1. **Quote the evidence.** Copy the turn or tool call that shows each problem. Drop a finding with no quote.
2. **Check what exists.** Search the project instruction files, docs, guards and task cards for the same fix. Drop a finding that is already covered.
3. **Sort safe from risky.**
   - **Safe:** an addition, or a one-line change, to an instruction file (`AGENTS.md`, `CLAUDE.md`) or a doc in this project. One `git revert` undoes it.
   - **Risky:** everything else, which includes code, hooks, lint rules, CI, skill bodies, any change over 20 lines and any file outside this project.
4. **Apply and commit the safe fixes.** Obey the project's git rules (branch, worktree, commit format). Skip a file that already has uncommitted changes, and make it a risky finding. Stage each file by its path and make one commit. The commit stays local: the user decides when to push. With no git repository, edit nothing and treat every finding as risky.
5. **Card the risky ones.** Create one task card for each with the task card tool, with the evidence quote and a `## Done when` list. With no card tool, list them in the report.
6. **Report in 5 lines or fewer:** what changed, what is carded, and the `git revert <sha>` command. With no finding, say so in one line.

## Done when

- [ ] Each kept finding has a quote and is in a commit, a card or the report.
- [ ] The report gives the revert command for each commit.
