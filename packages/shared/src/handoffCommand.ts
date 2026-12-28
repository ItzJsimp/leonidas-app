/**
 * The Handoff button sends a short command, so the chat shows only that. The server adds the
 * instructions on the way to the provider.
 */
export const HANDOFF_COMMAND_MESSAGE_PREFIX = "handoff-command:";

const HANDOFF_SKILL = "session-handoff";
/** The command when the handoff skill is not installed. */
const PLAIN_COMMAND = "/handoff";

const RESUME_PROMPT_RULE =
  "End your reply with the resume prompt in one ```text block. Leonidas puts that prompt in a new chat for me. If you cannot save a file, put the whole handoff in that block. Do not start the next task here.";

/** The message the user sees in the chat. */
export function handoffCommandText(skillNames: ReadonlyArray<string>): string {
  return skillNames.includes(HANDOFF_SKILL) ? `$${HANDOFF_SKILL}` : PLAIN_COMMAND;
}

/** The text the provider gets for a message. Only a handoff command changes. */
export function handoffProviderText(messageId: string, text: string): string {
  if (!messageId.startsWith(HANDOFF_COMMAND_MESSAGE_PREFIX)) return text;
  if (text.trim() !== PLAIN_COMMAND) {
    return `${text.trim()} Hand this chat off to a new chat. Write the handoff document now.\n\n${RESUME_PROMPT_RULE}`;
  }
  return [
    "Hand this chat off to a new chat.",
    "Write one handoff document in `handoff-docs/YYYY-MM-DD-<topic>.md` for an agent that has seen none of this chat. Use these headings: Goal, Current state, Next steps, Decisions and why, Dead ends, Files, How to verify, Open questions. Use exact paths and commands. Never write a password, key or token.",
    `The resume prompt names that file and the first next step. ${RESUME_PROMPT_RULE}`,
  ].join("\n\n");
}
