import type { KeybindingCommand, KeybindingShortcut } from "@t3tools/contracts";

export type MenuEntry =
  | "separator"
  | { readonly label: string; readonly command: KeybindingCommand }
  | { readonly label: string; readonly route: "/settings" | "/tasks" }
  | {
      readonly label: string;
      readonly edit: "undo" | "redo" | "cut" | "copy" | "paste" | "selectAll";
    }
  | { readonly label: string; readonly reload: true }
  | { readonly label: string; readonly toggleBar: true };

export interface MenuDefinition {
  readonly id: string;
  readonly label: string;
  readonly entries: readonly MenuEntry[];
}

// Every `command` entry reuses the app's keybinding handlers, so a menu click
// does exactly what the shortcut does.
export const MENUS: readonly MenuDefinition[] = [
  {
    id: "file",
    label: "File",
    entries: [
      { label: "New chat", command: "chat.new" },
      { label: "New chat without project", command: "chat.newWithoutProject" },
      "separator",
      { label: "Settings", route: "/settings" },
    ],
  },
  {
    id: "edit",
    label: "Edit",
    entries: [
      { label: "Undo", edit: "undo" },
      { label: "Redo", edit: "redo" },
      "separator",
      { label: "Cut", edit: "cut" },
      { label: "Copy", edit: "copy" },
      { label: "Paste", edit: "paste" },
      { label: "Select all", edit: "selectAll" },
    ],
  },
  {
    id: "view",
    label: "View",
    entries: [
      { label: "Toggle sidebar", command: "sidebar.toggle" },
      { label: "Toggle terminal", command: "terminal.toggle" },
      { label: "Toggle preview", command: "preview.toggle" },
      { label: "Toggle right panel", command: "rightPanel.toggle" },
      "separator",
      { label: "Hide menu bar", toggleBar: true },
      { label: "Reload", reload: true },
    ],
  },
  {
    id: "chat",
    label: "Chat",
    entries: [
      { label: "Find in chat", command: "chat.find" },
      { label: "Stop", command: "thread.stop" },
      "separator",
      { label: "Previous chat", command: "thread.previous" },
      { label: "Next chat", command: "thread.next" },
      { label: "Reopen closed view", command: "view.reopenClosed" },
    ],
  },
  {
    id: "tasks",
    label: "Tasks",
    entries: [
      { label: "Open tasks", command: "tasks.open" },
      { label: "Notifications", command: "notifications.open" },
    ],
  },
  {
    id: "tools",
    label: "Tools",
    entries: [
      { label: "Command palette", command: "commandPalette.toggle" },
      { label: "Capture", command: "capture.open" },
      { label: "Search project", command: "projectSearch.toggle" },
      { label: "Usage", command: "usage.open" },
    ],
  },
  {
    id: "window",
    label: "Window",
    entries: [{ label: "Swap layout", command: "layout.swap" }],
  },
  {
    id: "help",
    label: "Help",
    entries: [{ label: "Send feedback", command: "feedback.open" }],
  },
];

/** The key event a shortcut produces, so the existing handlers see a real shortcut. */
export function keyboardInitForShortcut(
  shortcut: KeybindingShortcut,
  isMac: boolean,
): KeyboardEventInit {
  return {
    key: shortcut.key,
    ctrlKey: shortcut.ctrlKey || (shortcut.modKey && !isMac),
    metaKey: shortcut.metaKey || (shortcut.modKey && isMac),
    altKey: shortcut.altKey,
    shiftKey: shortcut.shiftKey,
    bubbles: true,
    cancelable: true,
  };
}
