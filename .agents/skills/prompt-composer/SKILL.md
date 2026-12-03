---
name: "prompt-composer"
description: "Write, audit and grade prompts and agent instructions, or clarify a vague request with research. Use when writing or improving a prompt, brief or instruction, or a request is underspecified."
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

Compose, audit and grade prompts so the receiving agent takes the same path every run. Output: a scored diagnosis and one paste-ready prompt.

## Branches

- **Compose:** a request with no draft. Start at Phase 0.
- **Audit:** a draft exists. Keep its intent. Run Phase 0 only when the target model is unknown, then start at Phase 2.
- **Compress:** a long conversational request. Run Phase 0 and Phase 2, then Phase 3.
- **Clarify:** a vague request that needs research and a choice before work starts. Follow the Clarify section below. Formerly `prompt-improver`.

Neighbors: agent-read files (skills, AGENTS.md, CLAUDE.md) go to [`writing-for-agents`](../writing-for-agents/SKILL.md). The document theory behind Phase 2 is in [`writing-for-agents`](../writing-for-agents/SKILL.md). Image prompts go to `image-prompt-craft`. Ten prompts at once go to [`autonomous-prompts`](../autonomous-prompts/SKILL.md), which calls this skill per prompt.

## Pipeline

### Phase 0: Target model

Read the provider and model from the harness's live capabilities, not the app name. Live model names: `tools/model-router.md`. Pick one profile:

- **A, Minimal:** Claude. High steerability and native extended thinking.
- **B, Tool-centric:** Gemini, Antigravity.
- **C, Procedural:** Hermes, GLM, kanban workers, cron fleets.
- **D, Universal:** the target stays unknown after reading the context.

Ask the user only when two profiles stay plausible.

Done when: one profile letter and a one-line reason are written down.

### Phase 1: Intent and skills

1. Label the intent: Build, Bug fix, Refactor, Audit or System instruction.
2. Match the intent to `skills-index.md`. Open each chosen `SKILL.md` to confirm it exists.
3. Place each skill by mode. A manual copy-paste prompt gets its slash command on line 1 (`/grill-me`, `/implement`). An autonomous prompt gets this line in the body: `- **Required Skill:** Load and follow .agents/skills/<name>/SKILL.md before executing.`

Done when: every chosen skill resolves on disk, or the prompt names none.

### Phase 2: Precision audit

Test each sentence of the draft against five levers. Rewrite or delete it at the first fail.

- **No-op:** the model already obeys it by default ("write clean code", "think carefully"). Delete the whole sentence.
- **Positive:** state the target behavior, not the banned one. A prohibition stays only as a hard guardrail, paired with its positive target.
- **Checkable:** each done criterion is binary and observable ("`npm test` exits 0"). Replace "ensure code works".
- **Pointer:** branch-specific material sits behind a pointer, and the pointer's first word is its trigger.
- **Cache:** the agent can look up file trees and package lists with a tool. Cut them. Keep only the unwritten convention, the reason and the gotcha.

Done when: every sentence has survived all five levers or been rewritten.

### Phase 3: Structure

Open the chosen profile in [`references/profiles.md`](references/profiles.md) and write the prompt in that shape. Every profile has a goal, context pointers, rules and a verification step with a command or an observable end state.

Done when: `python .agents/skills/prompt-composer/scripts/lint-prompt.py -` exits 0 with the prompt on stdin.

### Phase 4: Grade in the chat until 100

Grade the prompt yourself, in this chat, with the checklist in "Grading checklist". Grade each prompt in turn when there are several. Do not delegate: see "No delegation".

1. Run every check. Write PASS or FAIL for each. For each FAIL, quote the failing line and write the fix.
2. Give a check its points only on PASS. A check is all or nothing. Never deduct for taste or style. Never deduct for a flaw you cannot quote.
3. Rewrite each failing line. Run `scripts/lint-prompt.py`. Grade every check again, because a rewrite can break a check that passed.
4. Repeat until the score is 100 and the linter exits 0. Never deliver a prompt that scores below 100. Never print a score that the checklist did not produce.
5. Escalate in two cases: the same check fails 3 rounds in a row, or the fix needs a fact only the user has (a path, a command, a limit). Ask one question with the structured question tool, apply the answer, and continue the loop.

Done when: the last round shows PASS on every check, the total is 100, and the linter exits 0.

### Phase 5: Deliver and persist

Print the score block, then one prompt in a fenced block. Make a second variant only when the user asks or two distinct run modes exist. Then apply the reuse test in [`references/persistence.md`](references/persistence.md). Write to `prompts/` only after the user says yes.

Done when: the score block and one fenced prompt are printed, and the reuse question is asked when the prompt qualifies.

## Grading checklist (100 points)

Each check is all or nothing. The points of the checks in a group add up to the group total.

**Clarity & Definition of Done (25)**

- **C1 (10):** The goal is one sentence with an action verb and an exact scope (a path, a surface or a count).
- **C2 (10):** Every verification line names a command and its expected result, a file that exists, or a table with named columns.
- **C3 (5):** Every deliverable names its format and where it goes (a chat table or a file path).

**Model Scaffolding Calibration (20)**

- **S1 (10):** The sections match the chosen profile in [`references/profiles.md`](references/profiles.md), in order. A slash command is line 1 in manual mode only.
- **S2 (10):** The prompt states a goal and a gate and has no numbered step script. Profile C only: each numbered gate ends on a checkable condition.

**Context Hygiene & Pointers (20)**

- **H1 (10):** Every file, doc and skill is a pointer with a path. The prompt pastes no file tree, no package list and no text copied from a pointed file.
- **H2 (10):** Each pointer path was checked with `ls` or `rg` in this session, and each cited fact was read in this session.

**Positive Framing & No-Op Pruning (20)**

- **P1 (10):** `scripts/lint-prompt.py` finds no no-op phrase and no vague done criterion.
- **P2 (10):** Every rule states a target behavior. Every prohibition sits in the same bullet as the positive target it protects.

**Scope & Guardrail Boundaries (15)**

- **G1 (8):** The prompt names the paths the agent may write and the paths it must leave untouched, or says it writes nothing.
- **G2 (7):** The prompt bounds each risky action that applies (commit, push, install, server start, secrets, spend), or states that none applies.

## Score block

Print the result of the last grading round:

- **Score:** `100 / 100`
- _Clarity & Definition of Done (25/25):_ C1, C2, C3 PASS.
- _Model Scaffolding Calibration (20/20):_ S1, S2 PASS.
- _Context Hygiene & Pointers (20/20):_ H1, H2 PASS.
- _Positive Framing & No-Op Pruning (20/20):_ P1, P2 PASS.
- _Scope & Guardrail Boundaries (15/15):_ G1, G2 PASS.
- **Key Enhancements:** 2 to 3 bullets naming what the grading rounds pruned or sharpened.

## Clarify a vague request

Use this for a request with a missing target, an unclear scope or unclear criteria. Skip Phases 0 to 5 and follow [references/clarify-workflow.md](references/clarify-workflow.md):

1. **Research first.** Read the conversation history, the codebase and the docs before you ask anything. Base every option on a real finding.
2. **Options.** Write 1 to 3 multiple-choice questions grounded in the findings. Mark one option "(Recommended)" with its technical reason. Ask no open-ended or yes/no question.
3. **Ask, then execute.** Ask with the structured question tool. Then carry out the original intent with the chosen options, as if it had been specified clearly. Check the result with tests or diagnostics.

More: [question patterns](references/clarify-question-patterns.md), [research strategies](references/clarify-research-strategies.md), [examples](references/clarify-examples.md).

## No delegation

Do every step of this skill in the chat: compose, audit, grade and rewrite. Never start a subagent, delegate a task, or call another model to write, grade or rewrite a prompt. The rule holds for any number of prompts. A skill that calls this one, such as `autonomous-prompts`, follows the same rule.

## Done when

1. `scripts/lint-prompt.py` exits 0 on the delivered prompt, and `--selftest` prints `selftest ok`.
2. The final grading round shows PASS on every check and a total of 100.
3. The score block lists all five lines, and they sum to 100.
4. No subagent and no delegated task was used.
5. Nothing is written to `prompts/` before the user says yes.
6. A Clarify run asked no question that its research could answer, and ended with the chosen option carried out.
