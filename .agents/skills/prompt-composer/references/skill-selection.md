# Skill selection

Open this file at Phase 1. Goal: name the few skills that the receiving agent can load and that fit the task. Each name resolves on disk in the agent's own project.

## Steps

1. **Classify.** Write four items in the diagnosis:
   - Purpose: build, bug fix, refactor, audit, research, design, release, docs, test, ops, authoring or plan.
   - Stack tags: for example PowerShell, shadcn, Effect.
   - Target root: the absolute folder where the receiving agent starts. It is not the folder where you write the prompt, and it is not the AIOS root unless the agent starts there. Ask one question when it is unknown.
   - Run mode: manual (the user pastes it), autonomous (nobody answers questions) or subagent brief.
2. **Discover.** Run `python scripts/rank-skills.py --root <target root> --task "<task in one sentence>" --mode <run mode>`. The script scans `.agents/skills` and `.claude/skills` under the root. It reads frontmatter only. It finds skills that the root `AGENTS.md`, `CLAUDE.md` and `.agents/rules/*.md` name. For each candidate it prints the score, the path, the flags `manual`, `interactive` and `EXCLUDE`, and `mandated-by <file>:<line>`.
   - The ranker proposes and can be noisy (a task that says "composer" matches `prompt-composer`). When the list looks wrong, run it again with `--list` and scan every name. Fit in step 4 decides, not the score.
   - Add the skill list of the current session only when the target root is the current project. Otherwise write "harness list unverified".
   - Use an index file of another repository only when the receiving agent works in that repository.
3. **Drop defaults.** Drop a skill when the root file already loads it for every task of this purpose (example: a root rule says every code change passes `performance-gate`). The agent loads it without a prompt line. Write the drop as `loaded by <file>:<line>`. Keep a skill that only matches by description. Agents skip such skills.
4. **Score Fit.** Give each remaining candidate a Fit from 0 to 3.

   | Fit | Meaning                                          |
   | --- | ------------------------------------------------ |
   | 3   | The description names this purpose.              |
   | 2   | The description names the stack or the artifact. |
   | 1   | Tangential.                                      |
   | 0   | No link.                                         |

   Add 3 (Gate) when a project rule requires the skill for this purpose and the root file does not load it for every task. Remove a candidate with Fit under 2 and no Gate. Remove an `EXCLUDE` skill: it needs answers from a user that an autonomous run cannot get.

5. **Rank and cap.** Sort by Fit plus Gate. Break a tie with the narrower description, then by name. Keep 5 or fewer: one primary workflow and up to 4 supporting skills. Write a reason of 10 words or fewer for each.
6. **Confirm.** Run `python scripts/lint-prompt.py --root <target root> --mode <run mode>` on the draft. It fails when a named path is missing, when `name` differs from the folder, when an interactive skill sits in an autonomous prompt, or when more than 5 skills appear. A scheduled or cloud run needs each skill committed in the repository. A skill that exists only on one machine is missing there.
7. **Place by run mode.**

   | Run mode       | Placement                                                                                                                                                               |
   | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | Manual         | `/primary-skill` alone on line 1. Use it only for a skill that the user can start and that exists in the target. Put the other skills in context as `Also load <path>`. |
   | Autonomous     | One line per skill in the context section, primary first: `- **Required Skill:** Load and follow <root-relative path> before executing.`                                |
   | Subagent brief | The paths, plus the 2 or 3 rules the subagent needs. The subagent cannot see the chat.                                                                                  |
   | Codex target   | Path lines only. Codex has no slash commands and reads only `.agents/skills`.                                                                                           |

   A manual-only skill in an autonomous prompt is read by its path. Do not start it with the Skill tool.

8. **No fit.** When no candidate passes step 4, write `Skills: none fit (<n> scanned, best score <x>)` in the diagnosis and add no skill line to the prompt. Do not pad the list. When the same gap appears three times, add one diagnosis line that suggests `find-skills` or `skill-creator`. Never install a skill.
9. **Record.** Print this table in the diagnosis. Rubric checks S1 to S4 read it.

   | skill            | path verified | reason                   | placement             |
   | ---------------- | ------------- | ------------------------ | --------------------- |
   | diagnosing-bugs  | yes           | crash needs a repro loop | Required Skill line 1 |
   | performance-gate | dropped       | loaded by AGENTS.md:18   | none                  |

## Why these rules

- A skill loads from its description. A weak match is skipped, and a skill that the agent cannot see is reported as not found.
- A recommendation needs a fit with the environment. A named skill may not help in a project that lacks its scripts.
- Scores below the floor produce no candidate. An empty list is a valid result.
