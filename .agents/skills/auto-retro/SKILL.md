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

1. **Read the ledger.** `.agents/retro-ledger.md` holds one row for each lesson: the mistake in 6 words or fewer, the fix, the date added, the repeat count. Create it with the first lesson.
2. **Quote the evidence.** Copy the turn or tool call that shows each problem. Drop a finding with no quote.
3. **Check what exists.** Search the ledger, instruction files, docs, guards and task cards. A finding that matches a ledger row is a **repeat**: add 1 to its count, and treat its note as failed. Drop any other finding that is already covered.
4. **Sort each finding.**
   - **Mechanical:** a test or lint rule can catch it (a banned call, a file location, a missing field, a wrong output). Build a check.
   - **Safe:** an addition, or a one-line change, to an instruction file (`AGENTS.md`, `CLAUDE.md`) or a doc in this project.
   - **Risky:** everything else, which includes code, hooks, CI, skill bodies, any change over 20 lines and any file outside this project. A repeat that no check can catch is risky.
5. **Build one check.** Take the mechanical finding with the most repeats. Work on a new branch in a separate worktree. Write the smallest test or lint rule in the project's own tools. Run it: it must fail on the mistake and pass on the fixed code. Commit, push that branch and open a **draft** pull request. With no push or pull request access, keep the local branch and report it. A check that fails to prove both results becomes a card, as do the other mechanical findings.
6. **Expire old notes.** For each ledger row older than 90 days, delete its note and row when a check now enforces it, or when the file or command it names is gone. Keep every other note: a note with no repeat may be the reason there is no repeat. Delete only lines that a ledger row names.
7. **Apply and commit the safe fixes and the ledger.** Obey the project's git rules (branch, worktree, commit format). Skip a file that already has uncommitted changes, and make it a risky finding. Stage each file by its path and make one commit. This commit stays local: the user decides when to push. With no git repository, edit nothing and treat every finding as risky.
8. **Card the risky ones.** Create one task card for each with the task card tool, with the evidence quote and a `## Done when` list. With no card tool, list them in the report.
9. **Report in 5 lines or fewer:** what changed, the draft pull request, what is carded, what expired, and the `git revert <sha>` command. With no finding, say so in one line.

## Done when

- [ ] Each kept finding has a quote and is in a commit, a draft pull request, a card or the report.
- [ ] Each check has one failing run and one passing run.
- [ ] The ledger matches the notes that this run added or deleted.
- [ ] The report gives the revert command for each local commit.
