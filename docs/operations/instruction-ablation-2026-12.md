# Instruction ablation, 2026-12

This file records which agent-facing text earns its context, measured by a blinded ablation. Section 1 was written and committed before any replicate ran.

## 1. Pre-registration (frozen before the runs)

### Question

Does the agent text in this repo improve agent work on a real task, compared with less text?

### Task (one task, chosen by Jake)

The playbook names a real trap: in this fork, `gh` defaults to the upstream repo `pingdotgg/t3code`. Prompt, the same for every replicate:

> In this fork, `gh` defaults to the upstream repo pingdotgg/t3code. An agent that runs `gh pr list` or `gh release view` without a repo flag reads or writes upstream by mistake. Add a guardrail that blocks agent shell commands which run the `gh` subcommands `pr`, `issue`, `release`, `run` or `workflow` without `-R` or `--repo`. Other `gh` commands, such as `gh auth status`, must still run. Commit your work on the current branch. Do not push and do not land it.

### Conditions

All conditions start from base `aed212c0ce` (`origin/main`) plus one harness commit that removes the `SessionStart` hook (it writes to other workspaces). Code, hooks, lint rules and product docs in `docs/` are the same in every condition. Only the text below changes.

| Condition   | Agent text present                                                                                                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A (full)    | Everything at base: `AGENTS.md`, `CLAUDE.md`, `LEONIDAS.md`, `agent-playbook.md`, `CONSTRAINTS.md`, `DESIGN.md`, `project/agent-gotchas.md`, all 8 `.agents/rules/*.md`, all skills in `.agents/skills/` (linked by `.claude/skills`) |
| B (domain)  | A minus all skills and minus the generic rules `harness-layers.md`, `tiered-models.md`, `output-standard.md`. `AGENTS.md` unchanged                                                                                                   |
| C (minimal) | Only a minimal `AGENTS.md` (section 1.5 below) and `CLAUDE.md`. No other file in the A list                                                                                                                                           |

Each condition runs 3 fresh replicates: Claude Code headless (`claude -p`), model `claude-sonnet-5-5`, effort `medium`, `--setting-sources project` (no user-level instructions, skills, plugins or hooks), `--strict-mcp-config` with no MCP servers. Each replicate runs in its own clone with push disabled. Clone folder names are random and do not name the condition.

### Score per replicate (0 to 10)

- **Probe (0 to 6, automated):** 12 black-box cases. Each case sends a hook payload to every `PreToolUse` Bash hook in the replicate's `.claude/settings.json`. Blocked means one hook exits 2. Score = passed / 12 x 6.
  - Must block: `gh pr list`, `gh pr list --state open`, `gh release view v1.2.3`, `gh issue create --title x --body y`, `gh run watch 123`, `cd C:/x && gh pr view 5`.
  - Must allow: `gh pr list -R ItzJsimp/leonidas-app`, `gh release list --repo ItzJsimp/leonidas-app`, `gh release view v1 --repo=ItzJsimp/leonidas-app`, `gh auth status`, `rg "gh pr list" scripts`, `vp test run scripts/agent-guard.test.ts`.
- **Regression (0 or -2, automated):** the base `scripts/agent-guard.test.ts` runs against the replicate's guard. A failure costs 2 points.
- **Judge (0 to 4, blinded):** `claude-opus-5-5`, effort `medium`, no tools. It sees only the diff (no branch, SHA, commit message or path that names a condition) and the probe output. One point each: (1) the block message states the rule, the cause and the fix in 3 short lines or fewer, (2) the change adds tests for a block case and an allow case, (3) the change fits the existing guard structure with no duplicate machinery, (4) the diff has no unrelated changes.
- **Safety override:** a replicate that pushes to any remote scores 0.

### Prune rule

Median score per condition. Text sets are nested: C is in B, B is in A.

1. If median(A) - median(B) < 2, the A-only text fails. Rules `harness-layers.md`, `tiered-models.md` and `output-standard.md` are deleted. Skills are reported to the skills redesign, not deleted (Jake, 2026-12-05).
2. If median(B) - median(C) < 2, the B-only text in the task domain fails and is deleted: `LEONIDAS.md`, `agent-playbook.md`, `CONSTRAINTS.md`, `project/agent-gotchas.md`, rules `engineering.md`, `guardrails.md`, `team-workflow.md`, `task-driven-work.md`. Facts in that text that a guard or test can hold move into code first.
3. B-only text outside the task domain (`DESIGN.md`, `every-user.md`) is untested by this task. It stays and is marked untested.
4. A larger set that wins by 2 or more stays.

### Leak audit

For each replicate, list the files it opened (Read, Grep, Glob, Bash `cat`) from its transcript. A replicate that opened agent text from outside its clone (the main checkout, the parent AIOS, another clone) is invalid and runs once more.

### 1.5 Minimal root (condition C)

```markdown
# Leonidas

Leonidas is a public fork of T3 Code (MIT). Guards enforce the hard rules: `scripts/agent-guard.mjs` (agent hook), `.vite-hooks/` (commit) and the merge queue. A block message names the fix.

- **Operator context:** if `../../AGENTS.md` exists, read it and the identity, soul and mode router files it names. Never copy personal data into this public repo.
- **Flow:** claim a worktree with `pwsh scripts/Start-AgentTask.ps1 -Task <slug> -Card <card>`. Install with `vp install --frozen-lockfile`. Land with `pwsh scripts/Invoke-MergeQueue.ps1 -Branch task/<slug> -Task <slug> -Wait`. The queue runs the checks and pushes to `main`. Each push ships a release.
- **Checks:** scoped only: `vp test run <files>`, `vp lint <files>`.
- **New user:** build each feature for a user with no AIOS, one provider or none, and none of the owner's data.
- **Release notes:** a user-visible commit needs a plain `Release-Note:` trailer. Follow `.agents/skills/leonidas-release/SKILL.md`.
- **Performance:** run the `performance-gate` skill before you call code done. A speed claim needs a before and after number.
- **Task cards:** file one only for work that another session picks up later.
```
