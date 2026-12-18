import type { TaskBoardCardUpdateInput } from "@t3tools/contracts";

import { priorityLabel, statusLabel, type TaskView } from "./taskBoard.logic";

/** An edit the server refused because the card changed after the user last saw it. */
export interface TaskConflict {
  readonly task: TaskView;
  /** The refused change, without the version check. */
  readonly patch: Omit<TaskBoardCardUpdateInput, "taskId" | "projectId" | "actor">;
}

export const isStaleFailure = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "reason" in error &&
  (error as { reason: unknown }).reason === "stale_revision";

/**
 * A change by item number (Done when edits) would hit the wrong item on a card that has moved on,
 * so only the plain field edits may be sent again over the newer card.
 */
export const canReapply = (patch: TaskConflict["patch"]): boolean =>
  patch.gates === undefined && patch.check === undefined;

const none = "None";
const text = (value: string | null | undefined) => (value ? value : none);

/** One line of the comparison: the user's value next to what the card holds now. */
export interface ConflictRow {
  readonly label: string;
  readonly mine: string;
  readonly now: string;
}

export function conflictRows(
  patch: TaskConflict["patch"],
  current: Pick<
    TaskView,
    | "title"
    | "status"
    | "priority"
    | "due"
    | "milestone"
    | "assignee"
    | "effort"
    | "labels"
    | "energy"
    | "verify"
    | "projectSlug"
    | "startFiles"
    | "blockedBy"
  >,
): ConflictRow[] {
  const rows: ConflictRow[] = [];
  const add = (label: string, mine: string | undefined, now: string) => {
    if (mine !== undefined && mine !== now) rows.push({ label, mine, now });
  };
  add("Title", patch.title, current.title);
  add("Status", patch.status && statusLabel(patch.status), statusLabel(current.status));
  add("Priority", patch.priority && priorityLabel(patch.priority), priorityLabel(current.priority));
  add("Due", patch.due === undefined ? undefined : text(patch.due), text(current.due));
  add(
    "Milestone",
    patch.milestone === undefined ? undefined : text(patch.milestone),
    text(current.milestone),
  );
  add(
    "Owner",
    patch.assignee === undefined ? undefined : text(patch.assignee),
    text(current.assignee),
  );
  add("Effort", patch.effort === undefined ? undefined : text(patch.effort), text(current.effort));
  add(
    "Project",
    patch.projectSlug === undefined ? undefined : text(patch.projectSlug),
    text(current.projectSlug),
  );
  add(
    "Labels",
    patch.labels?.join(", ") || (patch.labels ? none : undefined),
    text(current.labels.join(", ")),
  );
  add("Energy", patch.energy === undefined ? undefined : text(patch.energy), text(current.energy));
  add("Verify", patch.verify === undefined ? undefined : text(patch.verify), text(current.verify));
  add(
    "Start files",
    patch.startFiles?.join(", ") || (patch.startFiles ? none : undefined),
    text(current.startFiles?.join(", ")),
  );
  add(
    "Blocked by",
    patch.blockedBy?.join(", ") || (patch.blockedBy ? none : undefined),
    text(current.blockedBy?.join(", ")),
  );
  if (patch.gates !== undefined || patch.check !== undefined) {
    rows.push({ label: "Done when", mine: "Your change to the list", now: "Changed since" });
  }
  return rows;
}
