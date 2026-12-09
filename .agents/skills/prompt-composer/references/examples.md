# Worked examples

Open this file when you need a model of a skill selection, a scored prompt or a lost-points report. Examples 1 and 2 come from a real run on 2026-12-02 for the Leonidas app. Example 3 is illustrative: no real run has stopped under 100 yet. Example 4 is a golden test prompt. The folder `/workspace/leonidas-app` stands for the real app folder on the machine of the run.

## Example 1: skill selection for a Leonidas app prompt

Task: "Join the composer notices and the activity row into one always-visible card." Target root: the app repository. Run mode: autonomous. Profile A.

Diagnosis: `Purpose: build (UI). Stack: React, Vite+. Root: /workspace/leonidas-app. Mode: autonomous.`

Ranker output (first rows):

```text
1  7.1  subagent-builder   [manual]
2  6.9  chat-sync          [manual]
3  6.7  next-action        [interactive,EXCLUDE]
4  6.2  wayfinder
8  5.0  idea-to-ship
9  5.0  implement          [manual]
11 4.8  leonidas-release   mandated-by AGENTS.md:22
```

The list is noisy: "composer" and "chat" match unrelated skills. The writer scans `--list` and reads `mandated-by`. `design` and `test-leonidas-app` were not in the top rows.

| skill            | path verified              | Fit        | reason                                       | placement        |
| ---------------- | -------------------------- | ---------- | -------------------------------------------- | ---------------- |
| implement        | yes (manual, read by path) | 3          | test-first build with evidence               | Required Skill   |
| design           | yes                        | 3          | the UI must look right                       | Required Skill   |
| test-leonidas-app      | yes                        | 2 + Gate 3 | AGENTS.md:45 names it for UI checks          | Required Skill   |
| leonidas-release | yes                        | Gate 3     | AGENTS.md:22 covers user-visible changes     | Required Skill   |
| code-skimmer     | yes                        | 2          | ChatComposer.tsx has 7,106 lines             | named in context |
| performance-gate | dropped                    | none       | loaded by AGENTS.md:18 for every code change | none             |
| idea-to-ship     | rejected                   | 0 (Run)    | two approval stops need a user               | none             |
| design-audit     | rejected                   | 1          | test-leonidas-app already checks the UI            | none             |

## Example 2: the same prompt, scored to 100

History: round 0 scored 86 (D2 install step missing, P3 "do not push" against the merge queue, R3 no "do not work around", R4 no staging rule). Round 1 fixed all four. Final score 100.

Final prompt (target root `/workspace/leonidas-app`, mode autonomous):

```markdown
<task>
Join the composer notices and the activity row into one always-visible card above the chat input. Work in /workspace/leonidas-app. Write only under `apps/web/src/components/chat/`.
</task>

<context>
- Why: the composer stacks separate bars for notices and activity, and one card keeps them in one place.
- Claim your work area first: `pwsh -NoProfile -File scripts/Start-AgentTask.ps1 -Task join-composer-card -Card join-composer-notices-and-activity-rows-into-one-always-visible-card`. Edit only in the worktree it creates. Run `vp install --frozen-lockfile` there before any check.
- Start with `apps/web/src/components/chat/ComposerActivityStatus.tsx` (the activity row, 23 lines) and `apps/web/src/components/chat/ComposerBannerStack.tsx` (the notices). `ChatComposer.tsx` has 7,106 lines: outline it with `code-skimmer` before you read a range.
- The dev copy at http://localhost:15733 is always on. Check the UI there with `test-leonidas-app`.
- Skills: the project root file loads `performance-gate` for every code change, so this prompt does not repeat it.
- **Required Skill:** Load and follow .agents/skills/implement/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/design/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/test-leonidas-app/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/leonidas-release/SKILL.md before executing.
</context>

<rules>
- Choose reversible details and record each assumption in the report.
- Reuse the existing banner and activity components. Add no dependency.
- Run no `git push` and leave the main checkout alone. Land the work only with `pwsh -NoProfile -File scripts/Invoke-MergeQueue.ps1 -Branch task/join-composer-card -Task join-composer-card -Wait`, which pushes on green checks.
- Stage explicit paths only. Add the `Release-Note:` trailer to the commit, because the change is user-visible.
- If the dev copy is not running, finish the code and tests, mark the UI check unverified and stop. Stop after 2 failed fixes of the same error.
- Report work that cannot be done. Do not work around a failing check.
</rules>

<verification>
- `vp test run apps/web/src/components/chat/ComposerBannerStack.test.tsx` exits 0, and one new test shows a notice and an activity row inside one card.
- `vp run typecheck` and `vp lint` exit 0.
- A snapshot of http://localhost:15733 shows one element that holds both the notice text and the activity row.
- Report: files changed, check output, the merge queue result, open items. A failed or unrun check stays open.
</verification>
```

Score table (`lint-prompt.py --score --root ... --mode autonomous` decided the rows marked L):

| id  | pts | result   | evidence                                                                      |
| --- | --- | -------- | ----------------------------------------------------------------------------- |
| G1  | 4   | PASS     | "Join the composer notices and the activity row into one always-visible card" |
| G2  | 3   | PASS     | "Work in /workspace/leonidas-app. Write only under `apps/web/...`"            |
| G3  | 3   | PASS     | "Why: the composer stacks separate bars for notices and activity"             |
| D1  | 5   | PASS     | "`vp run typecheck` and `vp lint` exit 0"                                     |
| D2  | 5   | PASS     | "Run `vp install --frozen-lockfile` there before any check"                   |
| D3  | 5   | PASS     | new test and the snapshot gate the one deliverable                            |
| D4  | 5   | PASS     | "Report: files changed, check output, the merge queue result, open items"     |
| S1  | 4   | PASS     | diagnosis: "build (UI), app root, autonomous"                                 |
| S2  | 5   | PASS (L) | 4 paths resolve under the root                                                |
| S3  | 3   | PASS     | 5 skills, reasons in the table, `performance-gate` dropped                    |
| S4  | 3   | PASS     | `leonidas-release` AGENTS.md:22 and `test-leonidas-app` AGENTS.md:45 named          |
| X1  | 5   | PASS (L) | "Start with `ComposerActivityStatus.tsx` (the activity row, 23 lines)"        |
| X2  | 4   | PASS (L) | "outline it with `code-skimmer` before you read a range"                      |
| X3  | 3   | PASS     | "ComposerActivityStatus.tsx (the activity row, 23 lines)"                     |
| X4  | 3   | PASS     | "The dev copy at http://localhost:15733 is always on."                        |
| M1  | 4   | PASS     | "Profile A (Claude): task, context, rules, verification"                      |
| M2  | 3   | N/A      | no pasted material                                                            |
| M3  | 3   | PASS     | "Stop after 2 failed fixes of the same error."                                |
| P1  | 3   | PASS (L) | "Reuse the existing banner and activity components."                          |
| P2  | 3   | PASS     | "Run no `git push` ... Land the work only with"                               |
| P3  | 2   | PASS     | "which pushes on green checks" removes the conflict                           |
| P4  | 2   | PASS (L) | 0 emphasis words                                                              |
| R1  | 4   | PASS     | "Write only under `apps/web/src/components/chat/`"                            |
| R2  | 4   | PASS     | "Choose reversible details and record each assumption"                        |
| R3  | 4   | PASS     | "Report work that cannot be done. Do not work around a failing check."        |
| R4  | 3   | PASS     | "Stage explicit paths only."                                                  |
| L1  | 2   | PASS (L) | no em dash, no semicolon, no sentence over 20 words                           |
| L2  | 3   | PASS (L) | 355 words, cap 650                                                            |

Score: 100 / 100.

## Example 3: a prompt that stops under 100 (illustrative)

A prompt for a database migration in an autonomous batch, so nobody can answer a question. The project has no migration skill, and the user has not chosen between two rollback rules. In a chat with the user, the writer would ask one question first. After 3 rounds the best version scores 93.

Score: 93 / 100

| check | pts lost | why it cannot pass                                                                  | what fixes it                                                      |
| ----- | -------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| R2    | 4        | the ask-or-act rule depends on a rollback rule the user has not chosen              | the user picks "roll back on first error" or "continue and report" |
| S4    | 3        | the project rules name a data-safety skill that does not exist in the target folder | the user adds the skill, or accepts the rule as unmet              |

Rules shown: the total is the real total, each lost point has a cause outside the prompt, and the table says who can fix it.

## Example 4: no skill fits

Golden prompt: [`evals/prompts/g6-no-fit-audit.md`](../evals/prompts/g6-no-fit-audit.md). The diagnosis line reads `Skills: none fit (<n> scanned, best score <x>)` with the real numbers from the ranker. The prompt carries no skill line and the context says "Skills: none fit". Checks S2 to S4 are N/A with that reason, and the score still reaches 100.
