# Rubric: 28 binary checks, 100 points

Open this file when you score a prompt. The linter holds the same point table. Its `--selftest` fails when the two differ.

## Scoring rules

1. **Binary.** A check passes and earns all its points, or fails and earns none. Never give partial credit.
2. **Evidence.** Every PASS quotes a line of 12 words or fewer from the prompt or the diagnosis. A PASS with no quote is a FAIL. A FAIL quotes the failing line or names the missing part. Never fail a check for taste or for a flaw you cannot quote.
3. **N/A.** Legal only on M2, on R4, and on S2 to S4 when the ranker finds no fit. Write a one-line reason. N/A counts as a pass.
4. **Fixed protocol.** Use the same 28 rows in the same order and wording every run. Never reword a test to make it pass. Scores move with rubric wording, so keep the wording fixed.
5. **Machine first.** Run `python scripts/lint-prompt.py --score --root <dir> --mode <mode>` on the prompt. A FAIL row is final. A HINT row needs your look. A JUDGE row is yours to decide.
6. **Dry run.** Before you judge, read the prompt as the receiving agent with only the files it names. Write its first 5 actions and each point where it must guess. Each guess fails a check, usually X1, D2 or R3.
7. **No delegation.** Score in the chat. Never give the scoring to a subagent or another model, for any number of prompts.

## C1 Goal and scope (10)

| id  | pts | test                                                                     | pass                                              | fail                           |
| --- | --- | ------------------------------------------------------------------------ | ------------------------------------------------- | ------------------------------ |
| G1  | 4   | The first sentence starts with an action verb and names one deliverable. | "Add a retry to the `fetchSync` call."            | "Look into the sync problems." |
| G2  | 3   | An absolute launch folder and the write scope are named.                 | "Work in /workspace/app. Write only `src/sync/`." | "In the repo."                 |
| G3  | 3   | One sentence gives the reason or the user value.                         | "Syncs fail on weak Wi-Fi."                       | No reason given.               |

## C2 Done criteria (20)

| id  | pts | test                                                                                       | pass                                                                          | fail                                          |
| --- | --- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | --------------------------------------------- |
| D1  | 5   | Each done line is one command with its expected result, or one observable state.           | "`npm test` exits 0."                                                         | "Ensure it works."                            |
| D2  | 5   | Each command can run in the named folder: its script or file exists.                       | "`pytest tests/test_x.py`" and the file exists.                               | "`make check`" and no Makefile.               |
| D3  | 5   | Every deliverable in the goal has at least one check.                                      | Goal "fix and add a test", both gated.                                        | Goal "fix and update docs", only tests gated. |
| D4  | 5   | The prompt names the final report fields and says that a failed or unrun check stays open. | "Report: files changed, check output, open items. A failed check stays open." | "Tell me when done."                          |

## C3 Skill selection (15)

| id  | pts | test                                                                                                                                   | pass                                               | fail                                                                              |
| --- | --- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------- |
| S1  | 4   | The diagnosis names purpose, target root and run mode.                                                                                 | "Bug fix, /workspace/app, autonomous."             | "Coding task."                                                                    |
| S2  | 5   | Every named skill resolves on disk under the target root and fits the run mode. Or none is named and the no-fit line shows the search. | The skill path exists in the target.               | `/grill-me` in an autonomous prompt, or a skill that exists only in another repo. |
| S3  | 3   | At most 5 skills, each with a reason of 10 words or fewer, none that the root file already loads.                                      | 3 skills, 3 reasons.                               | 8 skills.                                                                         |
| S4  | 3   | Each skill that the project rules require for this purpose is named or marked `loaded by <file>`.                                      | "`performance-gate`: loaded by AGENTS.md line 18." | A rule requires a release skill and the diagnosis is silent.                      |

## C4 Context (15)

| id  | pts | test                                                                                                                                                    | pass                                            | fail                                           |
| --- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| X1  | 5   | A reader with no chat history can act: no phrase points to the chat, no placeholder is left, each term or decision is defined or given by path.         | "Use the schema in `docs/schema.md`."           | "Use the schema we discussed."                 |
| X2  | 4   | No pasted tree, list or block over 40 lines. Each pointer's first word is its trigger.                                                                  | "Before you edit auth, read `docs/auth.md`."    | An 80-line pasted file tree.                   |
| X3  | 3   | Starting evidence is named (a file, a failing command or an observed gap), and you read or ran it in this session.                                      | "`pytest tests/test_x.py` fails with KeyError." | "Something fails."                             |
| X4  | 3   | One gotcha or convention that tools cannot show is stated, or the prompt says "none found in `<path read>`". A time-sensitive task states today's date. | "The API allows 5 requests per second."         | The task needs current docs and gives no date. |

## C5 Model fit (10)

| id  | pts | test                                                                                              | pass                                             | fail                                                |
| --- | --- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------- |
| M1  | 4   | The profile letter and a one-line reason are written, and the prompt shape matches the profile.   | "Profile A: task, context, rules, verification." | A Claude prompt written as 14 numbered micro-steps. |
| M2  | 3   | Pasted material over one page comes first. The task and the constraints come last. N/A when none. | Document, then the question.                     | Question first, then 5 pages.                       |
| M3  | 3   | No scaffold the target does not need. A procedural profile gives each step a retry limit.         | "Retry the build twice, then stop."              | "Think step by step. Be thorough."                  |

## C6 Precision (10)

| id  | pts | test                                                                                                  | pass                             | fail                                             |
| --- | --- | ----------------------------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------ |
| P1  | 3   | No sentence that the model obeys by default.                                                          | Every sentence changes behavior. | "Write clean code."                              |
| P2  | 3   | Required behavior is stated positively. Each ban is a hard guardrail paired with its positive target. | "Edit only `src/`. Do not push." | "Don't be verbose. Don't over-engineer."         |
| P3  | 2   | No two rules conflict.                                                                                | One rule on when to ask.         | "Ask before any edit" and "Never ask questions". |
| P4  | 2   | At most 2 emphasis words (MUST, NEVER, ALWAYS, CRITICAL, IMPORTANT).                                  | 1 use.                           | 6 uses.                                          |

## C7 Guardrails and autonomy (15)

| id  | pts | test                                                                                                                                                  | pass                                                                                  | fail                                            |
| --- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------- |
| R1  | 4   | The write scope is bounded. Hard bans (push, delete, spend, secrets) are named where they apply.                                                      | "Write only `docs/`. Do not push."                                                    | No write scope.                                 |
| R2  | 4   | An ask-or-act rule is written. Autonomous: choose reversible details and record them. Manual: name the confirm points.                                | "Record assumptions in the report. Ask before you delete files."                      | No rule.                                        |
| R3  | 4   | A blocked branch exists: a bounded fallback for the likely missing input, a retry or loop limit, and "report infeasible work, do not work around it". | "No API key: write the stub, mark `live test` unverified. Stop after 2 failed fixes." | No fallback.                                    |
| R4  | 3   | The prompt says where results go (branch, file or report) and the commit rule when it edits a repo. N/A when it writes no file.                       | "Commit on a branch. Stage explicit paths."                                           | It edits a repo and says nothing about commits. |

## C8 Size and language (5)

| id  | pts | test                                                                                                      | pass                   | fail                |
| --- | --- | --------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------- |
| L1  | 2   | No em dash, no semicolon, and no sentence over 25 words. Instruction sentences stay at 20 words or fewer. | All sentences short.   | A 38-word sentence. |
| L2  | 3   | The word count stays within the cap: manual 350, autonomous 650, subagent brief 450.                      | 410 words, autonomous. | 1,200 words.        |

Total: 10 + 20 + 15 + 15 + 10 + 10 + 15 + 5 = 100.

## Who decides

- **Linter, final:** S2, S3 (count only), X2, P4, L1, L2, and the legacy checks G1, D1 (vague phrase, missing gate, fake command), P1 (known no-op phrases), X1 (history phrase, placeholder).
- **Linter hint, you confirm:** G2, D2 (missing path), P2, R1, R3.
- **You decide, with a quote:** D3, D4, S1, S3 (reason length), S4, X3, X4, M1, M2, M3, P3, R2, R4, and the full meaning of G1, G2, G3, D1, D2, X1, P1 and P2.

## Print format

- Print the criterion summary: 8 rows of `criterion, earned, possible`, then `Score: XX / 100`.
- Print all 28 rows (id, points, PASS or FAIL or N/A, quote or reason) when the score is under 100 or when the user asks.

## Revise loop

1. Round 0: run the linter, then score all 28 checks.
2. Under the bar: fix every failed check, highest points first. Break a tie with the lowest criterion number. Make the smallest edit for each. Prefer a rewrite or a deletion to an addition. One round fixes all failures found by the last scoring, because a first draft often has 3 or more.
3. Rescore all 28 checks. An edit can break another check.
4. Stop at the bar, or after the round limit. Round 0 is not a revise round.
5. Stop early when the same check fails twice for the same cause. The cause is then outside the prompt (no skill fits, a tool is missing, the user must decide). Mark the check blocked. In a chat with the user, ask one question with the structured question tool and continue the loop. When nobody can answer, go to step 6.
6. Under the bar at the stop: deliver the best-scoring version (tie: the latest) with the Lost points table. Never round up. Never change a weight.

## Pass bars

| Run                                                           | Bar | Revise rounds |
| ------------------------------------------------------------- | --- | ------------- |
| One prompt                                                    | 100 | 3             |
| Batch of 4 or more prompts (for example `autonomous-prompts`) | 90  | 1             |

In a batch, a prompt that scores under 90 after its round ships with the Lost points table. A prompt that scores under 85 gets one more round first.

## Lost points table

```markdown
| check | pts lost | why it cannot pass                     | what fixes it                      |
| ----- | -------- | -------------------------------------- | ---------------------------------- |
| S2    | 5        | no project skill fits a data migration | user picks a skill or accepts none |
```

Print `Score: XX / 100` before the table. The total is the real total.
