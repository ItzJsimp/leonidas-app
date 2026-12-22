/**
 * The two sentences the skill line's Stop and Undo buttons put in the message box. The server
 * reads them back from the chat, so the block lives in the chat history and needs no setting.
 */
export function stopSkillMessage(name: string): string {
  return `Do not use the ${name} skill in this chat.`;
}

export function allowSkillMessage(name: string): string {
  return `You may use the ${name} skill again in this chat.`;
}

const SENTENCE =
  /^(Do not use|You may use) the ([a-zA-Z0-9][a-zA-Z0-9:_-]*) skill (?:again )?in this chat\.$/gm;

/** A plugin skill is called "plugin:skill". The user knows it by the last part. */
const skillKey = (name: string) => name.slice(name.lastIndexOf(":") + 1).toLowerCase();

/** Applies the user's messages in order, so the last word on a skill wins. */
export function blockedSkillsFrom(
  texts: Iterable<string>,
  initial: ReadonlyArray<string> = [],
): ReadonlyArray<string> {
  const blocked = new Set(initial);
  for (const text of texts) {
    for (const [, verb, name] of text.replaceAll("\r", "").matchAll(SENTENCE)) {
      if (verb === "Do not use") blocked.add(skillKey(name!));
      else blocked.delete(skillKey(name!));
    }
  }
  return [...blocked];
}

export function isSkillBlocked(toolSkill: unknown, blocked: ReadonlyArray<string>): boolean {
  return typeof toolSkill === "string" && blocked.includes(skillKey(toolSkill.replace(/^\//, "")));
}
