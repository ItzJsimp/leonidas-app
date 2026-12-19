export interface AssistantSkillUse {
  readonly name: string;
  readonly reason: string;
}

const ANNOUNCEMENT = /^Using [`]?([a-zA-Z0-9][a-zA-Z0-9:_-]*)[`]?:[ \t]*(.+)$/;
const MAX_REASON_CHARS = 240;

/**
 * Splits the skill announcements ("Using grill-me: sharpen the plan") off the top of a reply.
 * The agent writes one such line for each skill it loads, so the line becomes a row under the
 * reply instead of text in it. Only leading lines count, only for skills the user has, and a
 * line still being typed stays in the text until its line break arrives.
 */
export function splitSkillAnnouncements(
  text: string,
  knownSkills: ReadonlySet<string>,
  streaming: boolean,
): { readonly text: string; readonly uses: ReadonlyArray<AssistantSkillUse> } {
  const lines = text.split("\n");
  const uses: AssistantSkillUse[] = [];
  let taken = 0;
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (trimmed === "") {
      if (taken > 0 && index === taken) {
        taken += 1;
        continue;
      }
      break;
    }
    const match = ANNOUNCEMENT.exec(trimmed);
    const unfinished = streaming && index === lines.length - 1;
    if (!match || unfinished || !knownSkills.has(match[1]!.toLowerCase())) break;
    uses.push({
      name: match[1]!,
      reason: match[2]!.replace(/[`]$/, "").trim().slice(0, MAX_REASON_CHARS),
    });
    taken = index + 1;
  }
  if (uses.length === 0) return { text, uses };
  return { text: lines.slice(taken).join("\n").replace(/^\n+/, ""), uses };
}

/** One use per skill name, first reason kept. */
export function dedupeSkillUses(uses: ReadonlyArray<AssistantSkillUse>): AssistantSkillUse[] {
  const seen = new Set<string>();
  return uses.filter((use) => {
    const key = use.name.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The words of the collapsed line: "Used grill-me · reason" or "Used 2 skills". */
export function describeSkillUses(uses: ReadonlyArray<AssistantSkillUse>): string {
  if (uses.length === 1) {
    const only = uses[0]!;
    return only.reason ? `Used ${only.name} · ${only.reason}` : `Used ${only.name}`;
  }
  return `Used ${uses.length} skills`;
}

/** The sentence the Stop button puts in the message box. It asks, it does not force. */
export function stopSkillMessage(name: string): string {
  return `Do not use the ${name} skill in this chat.`;
}

/** The sentence Allow again puts in the message box. */
export function allowSkillMessage(name: string): string {
  return `You may use the ${name} skill again in this chat.`;
}
