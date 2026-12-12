/**
 * Single-key shortcuts for the Tasks page. WCAG 2.1.4 asks that a shortcut made of one character
 * can be turned off, so every key here goes through `resolveShortcut`, which returns nothing
 * while the user has them switched off.
 */
export type ShortcutAction = "search" | "new" | "next" | "previous" | "toggleSelect" | "help";

export const SHORTCUTS_KEY = "leonidas-tasks:shortcuts:v1";

export type ShortcutRow = {
  readonly keys: ReadonlyArray<string>;
  readonly label: string;
  /** Keys that need no toggle: they use a modifier, or are not printable. */
  readonly alwaysOn?: boolean;
};

export const SHORTCUT_ROWS: ReadonlyArray<ShortcutRow> = [
  { keys: ["/"], label: "Search tasks" },
  { keys: ["n"], label: "New task" },
  { keys: ["j"], label: "Next task" },
  { keys: ["k"], label: "Previous task" },
  { keys: ["x"], label: "Select or clear the task" },
  { keys: ["?"], label: "Show this map" },
  { keys: ["Up", "Down"], label: "Move between rows", alwaysOn: true },
  { keys: ["Enter"], label: "Open the task", alwaysOn: true },
  { keys: ["Esc"], label: "Close the task", alwaysOn: true },
];

const KEY_ACTIONS: Readonly<Record<string, ShortcutAction>> = {
  "/": "search",
  n: "new",
  j: "next",
  k: "previous",
  x: "toggleSelect",
  "?": "help",
};

export type ShortcutEvent = {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  /** True when the key went to a field, menu or dialog that owns its own keys. */
  readonly inEditable: boolean;
};

/** The action a key press asks for, or null when it is off, typed in a field or has a modifier. */
export function resolveShortcut(event: ShortcutEvent, enabled: boolean): ShortcutAction | null {
  if (!enabled || event.inEditable) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  return KEY_ACTIONS[event.key] ?? null;
}

/** Reads the saved switch. Shortcuts are on until the user turns them off. */
export function parseShortcutsEnabled(raw: string | null): boolean {
  return raw !== "off";
}

export function serializeShortcutsEnabled(enabled: boolean): string {
  return enabled ? "on" : "off";
}
