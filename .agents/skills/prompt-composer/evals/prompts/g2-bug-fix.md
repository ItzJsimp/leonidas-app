<task>
Fix the crash when the sidebar opens with zero chats. Work in D:/app and write only under `src/sidebar/`.
</task>

<context>
- Why: new users see a white screen on first launch.
- Starting evidence: `npm test -- sidebar` fails with `TypeError: rows is undefined`.
- **Required Skill:** Load and follow .agents/skills/diagnosing-bugs/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/performance-gate/SKILL.md before executing.
</context>

<rules>
- Fix the cause once in the shared code. Add one regression test.
- Choose reversible details and record each assumption in the report.
- Do not push. Commit on a branch and stage explicit paths.
- If the failure does not reproduce, report the steps you tried and stop after 2 attempts.
</rules>

<verification>
- `npm test -- sidebar` exits 0 and the new test fails on the old code.
- Report: files changed, check output, open items. A failed or unrun check stays open.
</verification>
