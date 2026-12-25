import type { ContextMenuItem } from "@t3tools/contracts";
import type { SnoozePreset } from "@t3tools/client-runtime/state/thread-settled";

export type ThreadActionMenuId =
  | "open-parent-chat"
  | "new-chat-in-project"
  | "goal"
  | "popout"
  | "ai-desktop"
  | "new-thread-on-branch"
  | "filter-by-project"
  | "project-settings"
  | "pin"
  | "unpin"
  | "star"
  | "unstar"
  | "settle"
  | "unsettle"
  | "auto-settle"
  | "auto-settle:enabled"
  | "auto-settle:disabled"
  | "snooze"
  | `snooze:${string}`
  | "unsnooze"
  | "rename"
  | "regenerate-title"
  | "regenerate-title-hint"
  | "mark-unread"
  | "copy"
  | "copy-path"
  | "copy-branch"
  | "copy-thread-id"
  | "archive"
  | "delete";

export type DraftActionMenuId =
  | "copy"
  | "copy-path"
  | "copy-branch"
  | "project-settings"
  | "discard";

export function buildDraftActionMenuItems(options: {
  readonly hasPath: boolean;
  readonly hasBranch: boolean;
  readonly hasProject: boolean;
}): ReadonlyArray<ContextMenuItem<DraftActionMenuId>> {
  return [
    {
      id: "copy",
      label: "Copy",
      icon: "copy",
      disabled: !options.hasPath && !options.hasBranch,
      children: [
        ...(options.hasPath ? [{ id: "copy-path" as const, label: "Path", icon: "folder" }] : []),
        ...(options.hasBranch
          ? [{ id: "copy-branch" as const, label: "Branch", icon: "git-branch" }]
          : []),
      ],
    },
    ...(options.hasProject
      ? [{ id: "project-settings" as const, label: "Project settings", icon: "settings" }]
      : []),
    {
      id: "discard",
      label: "Discard draft",
      icon: "trash",
      destructive: true,
      separatorBefore: true,
    },
  ];
}

export interface ThreadActionMenuState {
  readonly canOperate: boolean;
  readonly branch: string | null;
  readonly projectFilter: {
    readonly label: string;
    readonly isActive: boolean;
  } | null;
  /** Desktop app only. Null hides the item; true means the chat is in its own window now. */
  readonly isPoppedOut: boolean | null;
  readonly isPinned: boolean;
  readonly isStarred: boolean;
  readonly isSettled: boolean;
  readonly autoSettleEnabled: boolean;
  readonly isSnoozed: boolean;
  readonly canSnoozeNow: boolean;
  readonly isRegeneratingTitle: boolean;
  /** Archive rejects a thread with an attached provider, so disable it here rather than let the action fail. */
  readonly isRunning: boolean;
  readonly supports: {
    readonly settlement: boolean;
    readonly autoSettleOptOut: boolean;
    readonly snooze: boolean;
    readonly pinning: boolean;
    readonly starring: boolean;
    readonly titleRegeneration: boolean;
  };
  readonly snoozePresets: ReadonlyArray<SnoozePreset>;
  /** Chat header only: where the chat lives and its tools. Null hides an item. */
  readonly header?: {
    readonly projectName: string | null;
    readonly parentTitle: string | null;
    readonly hasGoal: boolean | null;
    readonly aiDesktopOpen: boolean | null;
  };
}

/** Local navigation, read markers, and copying remain available to read-only clients. */
export function threadActionRequiresOperate(action: ThreadActionMenuId): boolean {
  return ![
    "open-parent-chat",
    "new-chat-in-project",
    "ai-desktop",
    "popout",
    "new-thread-on-branch",
    "project-settings",
    "mark-unread",
    "copy",
    "copy-path",
    "copy-branch",
    "copy-thread-id",
  ].includes(action);
}

export function buildThreadActionMenuItems(
  state: ThreadActionMenuState,
): ReadonlyArray<ContextMenuItem<ThreadActionMenuId>> {
  const header = state.header;
  const items: ReadonlyArray<ContextMenuItem<ThreadActionMenuId>> = [
    ...(header?.parentTitle
      ? [
          {
            id: "open-parent-chat" as const,
            label: `Open main chat: ${header.parentTitle}`,
            icon: "corner-up-left",
          },
        ]
      : []),
    ...(header?.projectName
      ? [
          {
            id: "new-chat-in-project" as const,
            label: `New chat in ${header.projectName}`,
            icon: "message-square-plus",
          },
        ]
      : []),
    ...(state.branch
      ? [
          {
            id: "new-thread-on-branch" as const,
            label: `New chat on ${state.branch}`,
            icon: "message-square-plus",
          },
        ]
      : []),
    ...(state.isPoppedOut !== null
      ? [
          {
            id: "popout" as const,
            label: state.isPoppedOut ? "Return to main window" : "Open in its own window",
            icon: "app-window",
          },
        ]
      : []),
    ...(state.supports.pinning
      ? [
          state.isPinned
            ? { id: "unpin" as const, label: "Unpin chat", icon: "pin-off" }
            : { id: "pin" as const, label: "Pin chat", icon: "pin" },
        ]
      : []),
    ...(state.supports.starring
      ? [
          state.isStarred
            ? { id: "unstar" as const, label: "Unstar chat", icon: "star" }
            : { id: "star" as const, label: "Star chat", icon: "star" },
        ]
      : []),
    ...(state.supports.settlement
      ? [
          state.isSettled
            ? { id: "unsettle" as const, label: "Unarchive chat", icon: "archive" }
            : { id: "settle" as const, label: "Archive chat", icon: "archive" },
        ]
      : []),
    ...(state.supports.snooze
      ? [
          state.isSnoozed
            ? { id: "unsnooze" as const, label: "Bring back now", icon: "clock" }
            : {
                id: "snooze" as const,
                label: "Snooze",
                icon: "clock",
                disabled: !state.canSnoozeNow,
                children: [
                  ...state.snoozePresets.map((preset) => ({
                    id: `snooze:${preset.id}` as const,
                    label: `${preset.label} (${preset.whenLabel})`,
                  })),
                  {
                    id: "snooze:custom" as const,
                    label: "Custom…",
                    separatorBefore: state.snoozePresets.length > 0,
                  },
                ],
              },
        ]
      : []),
    ...(header && header.hasGoal !== null
      ? [
          {
            id: "goal" as const,
            label: header.hasGoal ? "Change the goal…" : "Set a goal…",
            icon: "target",
            separatorBefore: true,
          },
        ]
      : []),
    ...(header && header.aiDesktopOpen !== null
      ? [
          {
            id: "ai-desktop" as const,
            label: header.aiDesktopOpen ? "Hide AI Desktop" : "Show AI Desktop",
            icon: "monitor",
            separatorBefore: header.hasGoal === null,
          },
        ]
      : []),
    { id: "rename", label: "Rename chat", icon: "pencil", separatorBefore: true },
    ...(state.supports.titleRegeneration
      ? [
          {
            id: "regenerate-title" as const,
            label: state.isRegeneratingTitle ? "Regenerating…" : "Regenerate title",
            icon: "refresh-cw",
            disabled: state.isRegeneratingTitle,
          },
          {
            id: "regenerate-title-hint" as const,
            label: "Regenerate title with hint…",
            icon: "refresh-cw",
            disabled: state.isRegeneratingTitle,
          },
        ]
      : []),
    { id: "mark-unread", label: "Mark unread", icon: "mail-open" },
    ...(state.projectFilter
      ? [
          {
            id: "filter-by-project" as const,
            label: state.projectFilter.isActive
              ? "Show all projects"
              : `Filter by ${state.projectFilter.label}`,
            icon: "folder-tree",
          },
        ]
      : []),
    ...(state.supports.autoSettleOptOut
      ? [
          {
            id: "auto-settle" as const,
            label: "Archive by itself",
            icon: "timer",
            children: [
              {
                id: "auto-settle:enabled" as const,
                label: "Enabled",
                checked: state.autoSettleEnabled,
              },
              {
                id: "auto-settle:disabled" as const,
                label: "Disabled",
                checked: !state.autoSettleEnabled,
              },
            ],
          },
        ]
      : []),
    {
      id: "copy",
      label: "Copy",
      icon: "copy",
      separatorBefore: true,
      children: [
        { id: "copy-path", label: "Path", icon: "folder" },
        ...(state.branch
          ? [{ id: "copy-branch" as const, label: "Branch", icon: "git-branch" }]
          : []),
        { id: "copy-thread-id", label: "Chat ID", icon: "hash" },
      ],
    },
    { id: "project-settings", label: "Project settings", icon: "settings" },
    // Archive is one state: the Archive shelf (settled), offered above as
    // "Archive chat". Only a server without the shelf keeps the older
    // hide-from-sidebar archive, so every server can still archive a chat.
    ...(state.supports.settlement
      ? []
      : [
          {
            id: "archive" as const,
            label: "Archive chat",
            icon: "archive",
            disabled: state.isRunning,
            separatorBefore: true,
          },
        ]),
    {
      id: "delete",
      label: "Delete",
      destructive: true,
      icon: "trash",
      separatorBefore: state.supports.settlement,
    },
  ];
  return state.canOperate
    ? items
    : items.map((item) =>
        threadActionRequiresOperate(item.id)
          ? {
              ...item,
              disabled: true,
              ...(item.children
                ? { children: item.children.map((child) => ({ ...child, disabled: true })) }
                : {}),
            }
          : item,
      );
}
