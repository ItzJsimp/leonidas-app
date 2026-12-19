import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

const FEEDBACK_KEY = "leonidas:skill-use-feedback";
const BLOCKED_KEY = "leonidas:skill-use-blocked";
const FEEDBACK = Schema.Record(Schema.String, Schema.Literals(["up", "down"]));
const BLOCKED = Schema.Record(Schema.String, Schema.Array(Schema.String));
const NO_FEEDBACK: Readonly<Record<string, "up" | "down">> = {};
const NO_BLOCKED: Readonly<Record<string, ReadonlyArray<string>>> = {};

export type SkillThumb = "up" | "down";

/**
 * What the user said about the skills in a reply, kept on this device only: a thumb for each
 * skill in each message, and the skills they asked an agent to stop using in each chat.
 * Nothing here leaves the browser. It is a record for the user, not a server setting.
 */
export function useSkillUseFeedback(messageId: string, threadKey: string) {
  const [feedback, setFeedback] = useLocalStorage(FEEDBACK_KEY, NO_FEEDBACK, FEEDBACK);
  const [blocked, setBlocked] = useLocalStorage(BLOCKED_KEY, NO_BLOCKED, BLOCKED);

  const thumbKey = (skill: string) => `${messageId}:${skill.toLowerCase()}`;
  const thumbOf = (skill: string): SkillThumb | null => feedback[thumbKey(skill)] ?? null;
  /** Pressing the thumb that is already on clears it. */
  const toggleThumb = (skill: string, thumb: SkillThumb) =>
    setFeedback((all) => {
      const key = thumbKey(skill);
      const rest = Object.fromEntries(Object.entries(all).filter(([entry]) => entry !== key));
      return all[key] === thumb ? rest : { ...rest, [key]: thumb };
    });

  const chatBlocked = blocked[threadKey] ?? [];
  const isBlocked = (skill: string) => chatBlocked.includes(skill.toLowerCase());
  const setSkillBlocked = (skill: string, value: boolean) =>
    setBlocked((all) => {
      const name = skill.toLowerCase();
      const next = (all[threadKey] ?? []).filter((entry) => entry !== name);
      if (value) next.push(name);
      const rest = Object.fromEntries(Object.entries(all).filter(([entry]) => entry !== threadKey));
      return next.length > 0 ? { ...rest, [threadKey]: next } : rest;
    });

  return { thumbOf, toggleThumb, isBlocked, setSkillBlocked };
}
