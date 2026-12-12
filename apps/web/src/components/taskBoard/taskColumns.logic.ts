/** The Table's property columns. The title is always shown, so it is not in this list. */
export type TaskColumn = "status" | "priority" | "project" | "owner" | "due" | "gates";

export const TASK_COLUMNS: ReadonlyArray<{ readonly id: TaskColumn; readonly label: string }> = [
  { id: "status", label: "Status" },
  { id: "priority", label: "Priority" },
  { id: "project", label: "Project" },
  { id: "owner", label: "Owner" },
  { id: "due", label: "Due" },
  { id: "gates", label: "Gates" },
];

export const COLUMNS_KEY = "leonidas-tasks:columns:v1";

/** Fixed track widths keep every row aligned: only the title flexes. The ends are the checkbox and the row menu. */
const TRACK: Record<TaskColumn, string> = {
  status: "7rem",
  priority: "6rem",
  project: "9rem",
  owner: "8rem",
  due: "7rem",
  gates: "7rem",
};

export const ALL_COLUMNS: ReadonlyArray<TaskColumn> = TASK_COLUMNS.map((column) => column.id);

/** Reads the saved list, ignoring anything unknown. A missing or broken save shows every column. */
export function parseColumns(raw: string | null): ReadonlyArray<TaskColumn> {
  if (!raw) return ALL_COLUMNS;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return ALL_COLUMNS;
    const known = ALL_COLUMNS.filter((column) => value.includes(column));
    return known;
  } catch {
    return ALL_COLUMNS;
  }
}

/** Shows or hides one column, keeping the columns in their fixed order. */
export function toggleColumn(
  visible: ReadonlyArray<TaskColumn>,
  column: TaskColumn,
  show: boolean,
): ReadonlyArray<TaskColumn> {
  return ALL_COLUMNS.filter((id) => (id === column ? show : visible.includes(id)));
}

/**
 * The CSS grid template for the leading cell (checkbox), the title and the visible columns. Rows
 * and the header share it, so cells line up.
 */
export function gridTemplate(visible: ReadonlyArray<TaskColumn>): string {
  return ["2.5rem", "minmax(0,1fr)", ...visible.map((column) => TRACK[column]), "2.5rem"].join(" ");
}

export type RowLayout = "grid" | "stacked" | "card";

/**
 * How a Table row lays out in the width the table has: aligned columns, two lines that keep every
 * property (tablet), or a card (phone). Zero means "not measured yet" and shows the wide layout.
 */
export function rowLayoutFor(width: number): RowLayout {
  if (width === 0) return "grid";
  if (width < 500) return "card";
  if (width < 900) return "stacked";
  return "grid";
}
