import type {
  TaskBoardChange,
  TaskBoardChangeRow,
  TaskBoardTaskPriority,
  TaskBoardTaskStatus,
} from "@t3tools/contracts";

export type BulkAction =
  | { readonly kind: "status"; readonly status: TaskBoardTaskStatus }
  | { readonly kind: "priority"; readonly priority: TaskBoardTaskPriority }
  | { readonly kind: "project"; readonly slug: string | null };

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
