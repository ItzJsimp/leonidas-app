import type { TaskBoardTask } from "@t3tools/contracts";
import { STOPPING_POINT_MAX } from "@t3tools/shared/stoppingPoint";

/**
 * True when someone set this card's stopping point since the run began. The activity log keeps
 * minutes, so the run start is rounded down: a write in the start minute still counts.
 */
export function stoppingPointSetSince(task: Pick<TaskBoardTask, "history">, runStartedAt: number) {
  const since = runStartedAt - (runStartedAt % 60_000);
  return task.history.some(
    (entry) => entry.timestamp >= since && /stopping point/i.test(entry.note ?? ""),
  );
}

/** The reply menu: its heading, the options, the recommendation and the quick replies. */
const MENU_LINE = /^[#>\-*\s]*(?:❓|➡️|💬|[A-Z]\)).*$/gmu;

/**
 * The stopping point the app writes when the agent wrote none: the tail of the run's last reply,
 * where an agent leaves what is done and what is next. Markup is removed, and the cut starts at a
 * sentence when one is near. A run that did not complete says so first. Null when there is no text.
 */
export function stoppingPointFromReply(reply: string | null | undefined, status: string) {
  const plain = (reply ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(MENU_LINE, "")
    .replace(/^[#>\-*\s]+/gm, "")
    .replace(/[*`_]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!plain) return null;
  const lead = status === "completed" ? "" : `Run ${status}. `;
  const room = STOPPING_POINT_MAX - lead.length;
  if (plain.length <= room) return lead + plain;
  const tail = plain.slice(-room);
  const sentence = /[.!?] (?=[A-Z0-9])/.exec(tail.slice(0, 150));
  return lead + (sentence ? tail.slice(sentence.index + 2) : tail);
}
