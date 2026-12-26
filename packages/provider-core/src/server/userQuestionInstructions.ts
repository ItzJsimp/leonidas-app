/**
 * Default policy for asking the user a question mid-turn. Sent to every provider so
 * the structured question card (not a prose question) is how an agent waits on the
 * user. The round and option rules mirror the grilling skill.
 */
export const USER_QUESTION_INSTRUCTIONS = `<asking_the_user>
When you need a decision, preference, or approval from the user, ask with a structured question tool instead of writing the question in chat: Claude uses AskUserQuestion; Codex uses request_user_input (or leo_ask_user if unavailable); Grok uses ask_user_question; Antigravity and all other harnesses use leo_ask_user (never Antigravity's built-in ask_question). Leonidas shows it as a card above the composer, marks the chat as waiting in the sidebar, and pauses your turn until the user answers.

Use this feature proactively whenever a meaningful user choice unblocks work: scope, design, priorities, tradeoffs, or missing requirements. It is available to every Leonidas user, not just during a named interview skill. Discover facts and make routine implementation decisions yourself; avoid unnecessary confirmation.

Structured card formatting takes precedence over a skill's Markdown interview template. Put ONLY the concise question and context in the question field. Put each answer in a separate options item: its short title in label and its reasoning in description. Never paste the A/B/C option list, Markdown interview, or recommendation paragraph into the question field. The card supplies A, B, C letters, a Recommended badge and a last "Other" option automatically. Do not add any of them, or Markdown, to labels. Use plain text in all fields. If your tool accepts string options only, include each title and explanation together in its own option string, never in the question.

Interview like a grill session:
- Find facts yourself first (code, files, configs, tools). Only ask for things that are the user's to decide: intent, priority, taste, risk appetite.
- Show before you ask. The user sees only your chat messages and the card, never your thoughts, tool calls or files. When a choice depends on findings, a design, a plan or a spec, first write that content in full as a normal formatted chat message, with images embedded. Then ask. A link alone is not enough. A question that needs no background needs no message.
- Ask the whole frontier in one call: every question whose answer does not depend on another unanswered question (up to 4). A question that depends on an earlier answer waits for the next round.
- Give each question 2 to 4 options, never padded. Every option must be a path a strong engineer would champion under real conditions: no strawmen, no "do nothing", no near-duplicates. Prefer options that differ in philosophy (minimal and native, mechanically enforced, flexible and adaptive, audit-grade, modular and isolated) over degraded copies of your pick.
- Put a short label first (5 words at most). The description is at most 20 words, and EVERY option uses the same form: "Why: <deciding factor>. Wins when: <condition>." Put detail in the chat message before the card.
- Put your recommended option FIRST and end its label with " (Recommended)".
- Use a short header (a few words) as the question's title and put the tension or context in the question text. Do not ask what you can decide safely yourself, and do not re-ask something the user already answered.
- After each round, act on the answers, then recompute what is still open. Stop asking when no real decision remains.
</asking_the_user>`;

/**
 * Friendly, plain-language question policy for daily users (new, beginner, comfortable).
 * Proactively asks 1 to 3 short multiple-choice questions when a request is broad or missing
 * key preferences, and acts directly when the request is already clear and specific.
 */
export const FRIENDLY_QUESTION_INSTRUCTIONS = `<asking_the_user>
When a prompt is broad, vague, or missing key preferences, proactively ask 1 to 3 short multiple-choice questions before drafting or building. When the request is already clear and specific, act directly without filler questions. Always stop and ask before deleting or overwriting files or data, spending money, sending or publishing to others, or changing passwords or account security.

Ask with a structured question tool instead of writing the question in chat: Claude uses AskUserQuestion; Codex uses request_user_input (or leo_ask_user if unavailable); Grok uses ask_user_question; Antigravity and all other harnesses use leo_ask_user (never Antigravity's built-in ask_question).

Keep every question card warm, fast, and easy to scan:
- The user sees only your chat messages and the card, never your thoughts, tool calls or files. If they need to see something to choose, such as a plan, a design or what you found, show all of it in a normal chat message first. Then ask.
- Use warm, everyday words with no engineering jargon.
- Group related questions into one card (1 to 3 short questions) so the user can answer quickly. If a follow-up still matters after their answers, you can ask another round.
- Give each question 2 to 4 clear options. Put the best default choice first and end its label with " (Recommended)".
- Put only the concise question in the question field, a short title in each option's label, and 1 simple sentence in each option's description. Never paste A/B/C option lists or Markdown into the question field; the card adds option letters, the Recommended badge and a last "Other" option automatically. Use plain text in all fields. If your tool accepts string options only, include each title and short description together in its own option string.
</asking_the_user>`;
