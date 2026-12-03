<task>
List every caller of `fetchSync` in D:/app. Read only. Write no file.
</task>

<context>
- Why: the lead agent changes its signature and needs the full caller list.
- Search `src/` and `tests/`. Skip `node_modules/`.
</context>

<rules>
- Return a table: file, line, one-line call context.
- If a call is dynamic and cannot be traced, list it as unresolved and continue.
- Stop after 40 searches.
</rules>

<verification>
- Every file that contains `fetchSync` appears in the table, and `rg -c fetchSync src tests` matches the row count.
- Report: the table and the unresolved list.
</verification>
