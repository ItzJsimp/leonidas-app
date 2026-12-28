type BuiltInColumn = "status" | "priority" | "project" | "owner" | "due" | "gates";
/** A custom property's column: its id is the card key. */
export type CustomColumn = `x_${string}`;
/** The Table's property columns. The title is always shown, so it is not in this list. */
export type TaskColumn = BuiltInColumn | CustomColumn;

export const isCustomColumn = (id: unknown): id is CustomColumn =>
  typeof id === "string" && id.startsWith("x_");

export const TASK_COLUMNS: ReadonlyArray<{ readonly id: BuiltInColumn; readonly label: string }> = [
  { id: "status", label: "Status" },
  { id: "priority", label: "Priority" },
  { id: "project", label: "Project" },
  { id: "owner", label: "Owner" },
  { id: "due", label: "Due" },
  { id: "gates", label: "Gates" },
];

export const COLUMNS_KEY = "leonidas-tasks:columns:v1";
export const LAYOUT_KEY = "leonidas-tasks:layout:v1";

/** Fixed track widths (px) keep every row aligned: only the title flexes. The ends are the checkbox and the row menu. */
const CUSTOM_WIDTH = 128;
const DEFAULT_WIDTH: Record<BuiltInColumn, number> = {
  status: 112,
  priority: 88,
  project: 128,
  owner: 112,
  due: 112,
  gates: 112,
};
// The live Status cell spends 50 px on chrome (trigger and chip padding, icon, gaps, chevron).
// 80 px keeps the icon and 3 characters of text visible.
export const COLUMN_MIN = 80;
export const COLUMN_MAX = 480;

/** One view's saved layout: the column order and the widths the user set (px). */
export type ColumnLayout = {
  readonly order: ReadonlyArray<TaskColumn>;
  readonly widths: Readonly<Partial<Record<TaskColumn, number>>>;
};
export const DEFAULT_LAYOUT: ColumnLayout = { order: TASK_COLUMNS.map((c) => c.id), widths: {} };

export const widthOf = (layout: ColumnLayout, column: TaskColumn) =>
  layout.widths[column] ?? (isCustomColumn(column) ? CUSTOM_WIDTH : DEFAULT_WIDTH[column]);

/** The layout with every shown column in its order; a new one goes last. */
export function withColumns(
  layout: ColumnLayout,
  columns: ReadonlyArray<TaskColumn>,
): ColumnLayout {
  const added = columns.filter((column) => !layout.order.includes(column));
  return added.length === 0 ? layout : { ...layout, order: [...layout.order, ...added] };
}

/** Columns leave in this order when the title would get less than its minimum. */
const DROP_ORDER: ReadonlyArray<TaskColumn> = ["owner", "gates", "project"];
/** The title keeps this much room (px) before a column is hidden. */
const MIN_TITLE_PX = 240;
/** The checkbox and menu tracks plus the gap between tracks, in px. */
const CHROME_PX = 80;
const GAP_PX = 8;

/**
 * The columns that fit beside a title of at least 240 px, and how many were hidden. Zero width means
 * "not measured yet" and keeps every column.
 */
export function fitColumns(
  width: number,
  visible: ReadonlyArray<TaskColumn>,
  layout: ColumnLayout = DEFAULT_LAYOUT,
): { readonly shown: ReadonlyArray<TaskColumn>; readonly hidden: number } {
  if (width === 0) return { shown: visible, hidden: 0 };
  const need = (columns: ReadonlyArray<TaskColumn>) =>
    CHROME_PX +
    MIN_TITLE_PX +
    columns.reduce((sum, column) => sum + widthOf(layout, column) + GAP_PX, GAP_PX);
  let shown = visible;
  // Custom columns go after the built-in ones that give way, the last one first.
  for (const drop of [...DROP_ORDER, ...visible.filter(isCustomColumn).toReversed()]) {
    if (need(shown) <= width) break;
    shown = shown.filter((column) => column !== drop);
  }
  return { shown, hidden: visible.length - shown.length };
}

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
export function gridTemplate(
  visible: ReadonlyArray<TaskColumn>,
  layout: ColumnLayout = DEFAULT_LAYOUT,
): string {
  return [
    "2.5rem",
    "minmax(0,1fr)",
    ...visible.map((column) => `${widthOf(layout, column)}px`),
    "2.5rem",
  ].join(" ");
}

/** The shown columns in the saved order. */
export const orderColumns = (visible: ReadonlyArray<TaskColumn>, layout: ColumnLayout) =>
  layout.order.filter((column) => visible.includes(column));

/** Sets one width, kept inside the limits. */
export function resizeColumn(layout: ColumnLayout, column: TaskColumn, px: number): ColumnLayout {
  const width = Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, px)));
  return { ...layout, widths: { ...layout.widths, [column]: width } };
}

/** The widest `column` may get while the title keeps its minimum room in `tableWidth`. */
export function maxWidthFor(
  tableWidth: number,
  visible: ReadonlyArray<TaskColumn>,
  layout: ColumnLayout,
  column: TaskColumn,
): number {
  const others = visible
    .filter((id) => id !== column)
    .reduce((sum, id) => sum + widthOf(layout, id) + GAP_PX, 0);
  const room = tableWidth - CHROME_PX - MIN_TITLE_PX - GAP_PX * 2 - others;
  return Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, room));
}

/** Moves `column` to the slot of `target`. The other columns keep their order. */
export function moveColumn(layout: ColumnLayout, column: TaskColumn, target: TaskColumn) {
  const from = layout.order.indexOf(column);
  const to = layout.order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return layout;
  const order = layout.order.filter((id) => id !== column);
  order.splice(to, 0, column);
  return { ...layout, order };
}

/** The shown column next to `column` (-1 left, 1 right), or null at the end. */
export function neighbor(
  visible: ReadonlyArray<TaskColumn>,
  column: TaskColumn,
  step: -1 | 1,
): TaskColumn | null {
  return visible[visible.indexOf(column) + step] ?? null;
}

/** Saved layouts by view. A broken save gives the default; bad widths and names are dropped. */
export function parseLayouts(raw: string | null): Record<string, ColumnLayout> {
  const out: Record<string, ColumnLayout> = {};
  try {
    const value: unknown = raw ? JSON.parse(raw) : null;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
    for (const [view, saved] of Object.entries(value)) {
      const { order, widths } = (saved ?? {}) as { order?: unknown; widths?: unknown };
      const known = (Array.isArray(order) ? order : []).filter(
        (id, i, all): id is TaskColumn =>
          (DEFAULT_LAYOUT.order.includes(id) || isCustomColumn(id)) && all.indexOf(id) === i,
      );
      const fixed: Partial<Record<TaskColumn, number>> = {};
      for (const id of new Set([...DEFAULT_LAYOUT.order, ...known])) {
        const px = (widths as Record<string, unknown> | null | undefined)?.[id];
        if (typeof px === "number" && Number.isFinite(px)) {
          fixed[id] = Math.round(Math.min(COLUMN_MAX, Math.max(COLUMN_MIN, px)));
        }
      }
      out[view] = {
        order: [...known, ...DEFAULT_LAYOUT.order.filter((id) => !known.includes(id))],
        widths: fixed,
      };
    }
  } catch {
    return {};
  }
  return out;
}

export type RowLayout = "grid" | "stacked" | "card";

/**
 * How a Table row lays out in the width the table has: aligned columns, two lines that keep every
 * property (tablet), or a card (phone). Zero means "not measured yet" and shows the wide layout.
 */
export function rowLayoutFor(width: number): RowLayout {
  if (width === 0) return "grid";
  if (width < 500) return "card";
  if (width < 680) return "stacked";
  return "grid";
}
