# Failure catalog

Open this file when a rubric check fails and you need the smallest fix. Each row maps a symptom to a cause, a fix and the check it clears. Fix one row at a time, then rescore.

| Symptom in a run                                                        | Likely cause                                                | Smallest fix                                                                       | Check      |
| ----------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------- |
| The agent asks a question nobody can answer                             | An autonomous prompt has no ask-or-act rule                 | Add: "Choose reversible details and record each assumption in the report."         | R2         |
| The agent edits files outside the task                                  | The write scope is missing                                  | Name the folder it may write and one hard ban                                      | R1, G2     |
| The agent stops after the first fix                                     | The gate covers one deliverable only                        | Add one check per deliverable in the goal                                          | D3         |
| The agent says "done" with a failing check                              | No rule on failed or unrun checks                           | Add: "A failed or unrun check stays open."                                         | D4         |
| The agent loops on the same failing fix                                 | No retry limit                                              | Add: "Stop after 2 failed fixes and report."                                       | R3         |
| Every command fails in a fresh worktree                                 | The prompt skips the install step the repo needs            | Name the install command and say to run it before any check                        | D2         |
| The agent refuses the merge queue because the prompt says "do not push" | The ban conflicts with a landing tool that pushes           | Ban `git push` itself. Name the tool that lands the work                           | P3         |
| The agent works around a broken test or tool                            | No rule for infeasible work                                 | Add: "Report infeasible work. Do not work around it."                              | R3         |
| The agent searches the whole repo first                                 | No starting evidence                                        | Name the file, the failing command or the observed gap                             | X3         |
| The agent invents a convention                                          | A hidden fact is missing                                    | State the one gotcha the tools cannot show                                         | X4         |
| The agent misreads "the schema" or "the plan"                           | The prompt points at the chat                               | Replace the phrase with a path                                                     | X1         |
| The agent ignores a skill you named                                     | The path is wrong, the skill is manual, or it needs answers | Run the linter with `--root`. Use a Required Skill line. Drop an interactive skill | S2         |
| The agent loads 8 skills and loses the thread                           | No cap                                                      | Keep 5 or fewer. Give each a reason of 10 words or fewer                           | S3         |
| The agent skips a gate the project requires                             | The rule lives in a root file the agent did not read        | Name the skill or write `loaded by <file>:<line>`                                  | S4         |
| Output is shallow on a hard task                                        | A scaffold fits another model                               | Use the profile of the target. Remove "think step by step"                         | M1, M3     |
| The agent over-triggers a rule                                          | Shouted words (MUST, NEVER)                                 | Cut emphasis to 2 words. Give the reason instead                                   | P4         |
| The agent does the banned thing                                         | The ban names the act and gives no target                   | State the wanted act first. Keep the ban as a guardrail                            | P2         |
| The agent follows one rule and breaks another                           | Two rules conflict                                          | Delete one. Keep the one with the reason                                           | P3         |
| The prompt runs long and the key rule is lost                           | Pasted material and no-ops                                  | Replace pasted text with a pointer. Delete no-op sentences                         | X2, P1, L2 |

How to use it: find the failed check id in the right column, read the row, apply the fix, rescore. Add a row only after a real run shows a new symptom.
