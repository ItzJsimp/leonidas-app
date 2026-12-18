import { todayIso } from "./taskCalendar.logic";
import type {
  TaskBoardChange,
  TaskBoardChangeRow,
  TaskBoardTaskPriority,
  TaskBoardTaskStatus,
} from "@t3tools/contracts";

export type BulkAction =
  | { readonly kind: "status"; readonly status: TaskBoardTaskStatus }
  | { readonly kind: "priority"; readonly priority: TaskBoardTaskPriority }
  | { readonly kind: "project"; readonly slug: string | null }
  | { readonly kind: "due"; readonly due: string | null }
  | { readonly kind: "assignee"; readonly assignee: string | null };

const DAY_MS = 86_400_000;

/** The due choices of the bulk bar: a day offset from today, or `null` to clear the date. */
export const BULK_DUE_PRESETS: ReadonlyArray<{
  readonly label: string;
  readonly days: number | null;
}> = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
  { label: "No due date", days: null },
];

export function bulkDueFor(days: number | null, now: number): string | null {
  return days === null ? null : todayIso(now + days * DAY_MS);
}

export function toggleChecked(checked: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(checked);
  if (!next.delete(id)) next.add(id);
  return next;
}

export function bulkChanges(ids: ReadonlyArray<string>, action: BulkAction): TaskBoardChange[] {
  return ids.map((taskId) => {
    switch (action.kind) {
      case "status":
        return { taskId, status: action.status };
      case "priority":
        return { taskId, priority: action.priority };
      case "project":
        return { taskId, projectSlug: action.slug };
      case "due":
        return { taskId, due: action.due };
      case "assignee":
        return { taskId, assignee: action.assignee };
    }
  });
}

export function summarizeChangeSet(
  rows: ReadonlyArray<Pick<TaskBoardChangeRow, "outcome" | "reason">>,
) {
  const refused = rows.filter((row) => row.outcome === "refused");
  return {
    changed: rows.filter((row) => row.outcome === "changed").length,
    refused: refused.length,
    firstReason: refused[0]?.reason ?? null,
  };
}
