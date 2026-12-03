<task>
Audit the cron schedule in `ops/crontab.txt` for overlapping jobs. Work in D:/app and write only `ops/audit.md`.
</task>

<context>
- Why: two nightly jobs hit the database at the same minute.
- Skills: none fit. The project has no cron or ops skill.
</context>

<rules>
- Choose reversible details and record each assumption in the report.
- Do not change `ops/crontab.txt`. Do not push.
- If a job line cannot be parsed, list it as unparsed and continue. Stop after one pass.
</rules>

<verification>
- The file `ops/audit.md` exists and lists every job in `ops/crontab.txt` with its minute.
- Report: files changed, check output, open items. A failed or unrun check stays open.
</verification>
