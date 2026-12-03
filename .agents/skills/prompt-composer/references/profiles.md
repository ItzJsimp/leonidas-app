# Prompt profiles

Open the section for the profile chosen in Phase 0. Skip the others. Read the live model names from the harness's model list. Every profile ends with a verification step that names a command or an observable state, and with a report line.

Each profile carries `checked:` (the date its rules were last compared with the source) and the source. Refresh a profile when its date is older than 90 days.

## Profile A: Minimal (Claude)

checked: 2026-12-02. Sources: [Anthropic prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices), [Anthropic context engineering, 2025-09-29](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents).

Claude follows a goal with reasons. State the goal, the context pointers and the gate. Leave the steps out. Give the reason behind each rule. Use XML tags. Put long material first. Use 3 to 5 varied examples only when the output format needs them. Keep emphasis words rare.

```markdown
[/primary-skill, manual mode only]
<task>
[Action verb + one deliverable. Work in <absolute folder>. Write only <scope>.]
</task>

<context>
- Why: [one sentence]
- Start with: [files, a failing command or an observed gap]
- Gotcha: [one fact the tools cannot show]
- [Required Skill line per skill, autonomous mode only]
</context>

<rules>
- [Positive target behavior]
- [Hard ban, paired with the positive target above]
- [Ask-or-act rule]
- If [likely missing input], [bounded fallback]. Stop after [N] failed attempts.
</rules>

<verification>
- [One command and its expected result, or one observable state]
- Report: [fields]. A failed or unrun check stays open.
</verification>
```

## Profile B: Tool-centric (Gemini)

checked: 2026-12-02. Sources: [Google AI Studio prompt design](https://aistudio.google.com/docs/prompting-strategies), [Gemini 3 start guide](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/start/get-started-with-gemini-3.md.txt). Both pages show no date.

- Use one delimiter style: Markdown sections `## Objective`, `## Environment and Tools`, `## Constraints`, `## Verification`.
- Put long material first. Put the task and the constraints last.
- Define vague terms. Use measurable limits ("3 sentences or less").
- The default answer is terse. Ask for detail when the report needs it.
- Name each tool the agent may call and its parameters. Separate read steps from steps that change state. State the plan and validation step. State when to ask and when to act.
- State today's date for time-sensitive work.
- Write verification as a CLI command that runs first.

## Profile C: Procedural (Hermes, GLM, kanban workers, cron fleets)

checked: 2026-12-02. Source: house practice for weaker or cheaper workers.

- Numbered gates: Step 1, Step 2, Step 3. Each step ends on a checkable condition.
- Output as a JSON schema or a Markdown table.
- Give each error branch a retry limit and a stop condition.

## Profile D: Universal default

checked: 2026-12-02. Use when the target stays unknown. Use four sections: Goal Statement, Context and Constraints, Execution Focus, Definition of Done. Keep tokens dense and the gate checkable.

## Profile E: Outcome and stop rules (OpenAI and Codex models)

checked: 2026-12-02. Sources: [GPT-5 prompting guide](https://developers.openai.com/cookbook/examples/gpt-5/gpt-5_prompting_guide), [GPT-5.1 guide](https://developers.openai.com/cookbook/examples/gpt-5/gpt-5-1_prompting_guide), [Prompt guidance](https://developers.openai.com/api/docs/guides/prompt-guidance). The pages show no date, and the two cookbook pages carry an archived notice.

- Start from a minimal prompt. Add a rule only for a failure you saw.
- Name the outcome and the decisions that need the user. Say that everything else proceeds.
- Make reversible assumptions, record them in the report, and continue. Do not ask to confirm them.
- Set a search budget with an early stop. State when the agent hands back. Use a lower threshold for destructive or paid actions.
- Add a loop breaker: after repeated edits with no progress, stop and summarize.
- Require a last check that every part of the request is met. Never end with only a plan.
- Remove contradictory rules. The model spends effort to reconcile them.
- Describe each custom tool by when, why and how.
- Use medium reasoning effort by default. Raise it only for the hardest tasks.
- Keep the final answer self-contained. Do not pass reasoning shorthand into a subagent brief.
- Use Profile A's section layout. Replace the XML tags with Markdown headings when the target is a Codex session.
