/diagnosing-bugs
<task>
Find why `npm test -- sidebar` fails with `TypeError: rows is undefined`. Work in D:/app and write only under `src/sidebar/`.
</task>

<context>
- Why: the sidebar crashes on first launch.
- Start with `src/sidebar/list.tsx`.
- Also load .agents/skills/performance-gate/SKILL.md before you commit.
</context>

<rules>
- Ask before you delete a file or change a shared type.
- Do not push. Stage explicit paths.
- If the failure does not reproduce, stop and report the steps you tried.
</rules>

<verification>
- `npm test -- sidebar` exits 0.
- Report: files changed, check output, open items. A failed check stays open.
</verification>
