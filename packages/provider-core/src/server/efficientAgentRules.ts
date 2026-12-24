/** Token-saving habits sent to every provider. Keep under 400 tokens (about 1600 characters). */
export const EFFICIENT_AGENT_RULES = `<efficient_work>
Cut waste, never depth: build, design and planning work covers every feature, state and component the request implies.
- Grep or glob first, then read only those line ranges.
- Do not re-read a file you read or edited unless it may have changed.
- Batch independent calls in one step.
- Filter command output at the source. Never print a whole log or build output.
- Run the smallest check that proves the change (one test file, one typecheck scope).
- Give subagents a self-contained brief and ask for a short, structured return.
- Do not restate the question or recap tool output the user can see.
</efficient_work>`;
