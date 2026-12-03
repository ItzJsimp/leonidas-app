---
name: "prompt-composer"
description: "Write, audit and grade prompts, briefs and agent instructions that one agent hands to another: pick the skills the receiving agent can load, score the prompt out of 100 and revise it until it passes. Also clarifies a vague request with research. Use when writing or improving a prompt, handoff or instruction, or when a request is underspecified."
category: "agents"
scope: "structural"
distribution: "portable"
type: "skill"
id: "skill-prompt-composer"
title: "Prompt Composer"
kind: "procedure"
load: "on-demand"
owner: "shared"
verified: "2026-12-02"
related: ["skills-index", "writing-for-agents", "model-router", "prompt-standard"]
generated: false
license: MIT
---

# Prompt Composer

Write a prompt that another agent can run alone and get right. Output: a diagnosis (profile, skills, score) and one paste-ready prompt that scores 100 out of 100, or a list of each point lost and why.

## Branches

- **Compose:** a request with no draft. Start at Phase 0.
- **Audit:** a draft exists. Keep its intent. Run Phase 0 only when the target model is unknown, then run Phases 1 to 4. A wrong skill line fails the audit.
- **Compress:** a long conversational request. Run Phases 0 to 4.
- **Clarify:** a vague request that needs research and a choice before work starts. Follow the Clarify section below. Formerly `prompt-improver`.

Neighbors: agent-read files (skills, AGENTS.md, CLAUDE.md) go to [`writing-for-agents`](../writing-for-agents/SKILL.md), which also holds the theory behind Phase 2. Image prompts go to `image-prompt-craft`. Ten prompts at once go to [`autonomous-prompts`](../autonomous-prompts/SKILL.md), which calls this skill for each prompt.

## Pipeline

### Phase 0: Target model

Read the provider and model from the harness's live capabilities, not the app name. Pick one profile from [`references/profiles.md`](references/profiles.md):

- **A, Minimal:** Claude.
- **B, Tool-centric:** Gemini.
- **C, Procedural:** Hermes, GLM, kanban workers, cron fleets.
- **D, Universal:** the target stays unknown after reading the context.
- **E, Outcome and stop rules:** OpenAI and Codex models.

Ask the user only when two profiles stay plausible.

Done when: one profile letter and a one-line reason are written down.

### Phase 1: Purpose and skills

Skills: read [`references/skill-selection.md`](references/skill-selection.md) and follow its 9 steps.

1. Write the purpose, the stack tags, the target root (the folder where the receiving agent starts) and the run mode.
2. Run `python scripts/rank-skills.py --root <target root> --task "<one sentence>" --mode <mode>`. It lists the skills in the target project and the skills its root rules name.
3. Drop a skill that the root file already loads for every task of this purpose. Score the rest on Fit. Keep 5 or fewer, each with a reason of 10 words or fewer.
4. Place each skill by run mode: a slash command on line 1 (manual), a `Required Skill` line (autonomous), or paths in the brief (subagent).
5. When nothing fits, write `Skills: none fit (<n> scanned, best score <x>)` and name no skill.

Done when: every named skill resolves under the target root (`lint-prompt.py --root` passes), or the no-fit line is written.

### Phase 2: Precision audit

Test each sentence of the draft against seven levers. Rewrite or delete it at the first fail.

- **No-op:** the model already obeys it by default ("write clean code", "think carefully"). Delete the whole sentence.
- **Positive:** state the target behavior, not the banned one. A prohibition stays only as a hard guardrail, paired with its positive target.
- **Checkable:** each done criterion is binary and observable ("`npm test` exits 0"). Replace "ensure code works".
- **Pointer:** branch-specific material sits behind a pointer, and the pointer's first word is its trigger.
- **Cache:** the agent can look up file trees and package lists with a tool. Cut them. Keep the unwritten convention, the reason and the gotcha.
- **Reason:** each rule that is not obvious carries its reason in a few words.
- **Consistent:** no two rules conflict, and a MUST or NEVER word appears at most twice.

Done when: every sentence has survived all seven levers or been rewritten.

### Phase 3: Structure

Structure: open the chosen profile in [`references/profiles.md`](references/profiles.md) and write the prompt in that shape. Every profile has a goal, context pointers, rules, a blocked branch, a verification step with a command or an observable end state, and a report line.

Done when: `python scripts/lint-prompt.py <file> --root <target root> --mode <mode>` exits 0.

### Phase 4: Score and revise

Scoring: read [`references/rubric.md`](references/rubric.md) for the 28 checks, the examples and the print format. Failures: read [`references/failure-catalog.md`](references/failure-catalog.md) for the smallest fix per check.

The score is 100 points over 8 criteria. Every check is binary and needs a quoted line as evidence.

| Criterion                  | Pts | Checks      |
| -------------------------- | --- | ----------- |
| C1 Goal and scope          | 10  | G1 G2 G3    |
| C2 Done criteria           | 20  | D1 D2 D3 D4 |
| C3 Skill selection         | 15  | S1 S2 S3 S4 |
| C4 Context                 | 15  | X1 X2 X3 X4 |
| C5 Model fit               | 10  | M1 M2 M3    |
| C6 Precision               | 10  | P1 P2 P3 P4 |
| C7 Guardrails and autonomy | 15  | R1 R2 R3 R4 |
| C8 Size and language       | 5   | L1 L2       |

Total: 10 + 20 + 15 + 15 + 10 + 10 + 15 + 5 = 100.

Grade the prompt yourself, in this chat. Grade each prompt in turn when there are several. Do not delegate (see "No delegation").

1. **Dry run.** Read the prompt as the receiving agent with only the files it names. List the first 5 actions and each point where it must guess.
2. **Score.** Run `python scripts/lint-prompt.py <file> --root <target root> --mode <mode> --score`. A FAIL row is final. Score the JUDGE rows and confirm the HINT rows. Write all 28 rows. A PASS quotes a line. A check earns its points only on PASS. A FAIL quotes the failing line or the missing part. Never deduct for taste or for a flaw you cannot quote.
3. **Revise.** The bar is 100. When the score is lower, fix every failed check, highest points first (tie: lowest criterion number). Make the smallest edit for each. Prefer a rewrite or a deletion to an addition. Then rescore all 28 checks, because an edit can break another check.
4. **Stop** at 100, or after 3 revise rounds. Stop early when one check fails twice for the same cause, or when the fix needs a fact only the user has (a path, a command, a limit). Mark the check blocked.
5. **Blocked.** In a chat with the user, ask one question with the structured question tool, apply the answer, and continue the loop. When nobody can answer (an autonomous run, or a batch), deliver the best-scoring version with its real score and a table of check id, points lost, why it cannot pass and what fixes it. Never round up. Never change a weight. Never print a score that the 28 rows did not produce.
6. **Batch bar.** For 4 or more prompts (autonomous-prompts), the bar is 90 with 1 revise round. A prompt under 90 ships with its lost points. A prompt under 85 gets one more round first.

Done when: the score is 100, or the lost points table is printed and the total matches the 28 rows.

### Phase 5: Deliver and persist

Print the diagnosis (profile line, skills table, criterion summary with `Score: XX / 100`), then one prompt in a fenced block. Print all 28 rows when the score is under 100 or when the user asks. Make a second variant only when the user asks or two distinct run modes exist. Persistence: apply the reuse test in [`references/persistence.md`](references/persistence.md). Write a prompt file only after the user says yes.

Done when: the diagnosis and one fenced prompt are printed, and the reuse question is asked when the prompt qualifies.

## Clarify a vague request

Use this for a request with a missing target, an unclear scope or unclear criteria. Skip Phases 0 to 5 and follow [references/clarify-workflow.md](references/clarify-workflow.md):

1. **Research first.** Read the conversation history, the codebase and the docs before you ask anything. Base every option on a real finding.
2. **Options.** Write 1 to 3 multiple-choice questions grounded in the findings. Mark one option "(Recommended)" with its technical reason. Ask no open-ended or yes/no question.
3. **Ask, then execute.** Ask with the structured question tool. Then carry out the original intent with the chosen options, as if it had been specified clearly. Check the result with tests or diagnostics.

More: [question patterns](references/clarify-question-patterns.md), [research strategies](references/clarify-research-strategies.md), [examples](references/clarify-examples.md).

## Examples

Worked examples: read [`references/examples.md`](references/examples.md) for a skill selection, a prompt that scores 100, a prompt that stops under 100 and a no-fit case.

## No delegation

Do every step of this skill in the chat: compose, audit, grade and rewrite. Never start a subagent, delegate a task, or call another model to write, grade or rewrite a prompt. The rule holds for any number of prompts. A skill that calls this one, such as `autonomous-prompts`, follows the same rule.

## Done when

1. `python scripts/lint-prompt.py --selftest` and `python scripts/rank-skills.py --selftest` print `selftest ok`.
2. The delivered prompt exits 0 from the linter with `--root` and `--mode`.
3. The criterion points sum to 100, and the printed total matches the 28 rows.
4. Every named skill resolves under the target root, or the no-fit line is printed.
5. No subagent and no delegated task was used.
6. Nothing is written to a prompt file before the user says yes.
7. A Clarify run asked no question that its research could answer, and ended with the chosen option carried out.
