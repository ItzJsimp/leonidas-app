<task>
Add a retry with backoff to the `fetchSync` call in `src/sync/client.ts`. Work in D:/app and write only under `src/sync/`.
</task>

<context>
- Why: syncs fail on weak Wi-Fi and users lose edits.
- Start with `src/sync/client.ts` and `docs/sync.md`.
- The server allows 5 requests per second. No tool shows this limit.
- **Required Skill:** Load and follow .agents/skills/diagnosing-bugs/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/performance-gate/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/deep-research/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/reui-design/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/release-notes/SKILL.md before executing.
- **Required Skill:** Load and follow .agents/skills/grill-me/SKILL.md before executing.
</context>

<rules>
- Choose reversible details and record each assumption in the report.
- Do not push. Commit on a branch and stage explicit paths.
- If the test server is unavailable, write the unit test with a fake clock and mark the live test unverified. Stop after 2 failed fixes.
</rules>

<verification>
- `npm test -- sync` exits 0.
- Report: files changed, check output, open items. A failed or unrun check stays open.
</verification>
