import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { ChevronRightIcon, PlusIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { ProjectFavicon } from "../ProjectFavicon";
import { useRowTouchGestures } from "../Sidebar.touch";
import { Input } from "../ui/input";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { ListedChat, ListedProject, ListedState } from "./projectList.logic";
import { Tip } from "~/components/twoState/Tip";

const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none";
const TOUCH = "max-sm:min-h-11 pointer-coarse:min-h-11";
const CHATS_SHOWN = 6;

export const LISTED_DOT: Record<ListedState, string> = {
  waiting: "bg-warning",
  failed: "bg-error",
  working: "bg-state",
  review: "bg-success",
  idle: "bg-muted-foreground/60",
};
const TEXT: Record<ListedState, string> = {
  waiting: "text-warning-foreground",
  failed: "text-error-foreground",
  working: "text-state-text",
  review: "text-sidebar-muted-foreground",
  idle: "text-sidebar-muted-foreground",
};
const SPOKEN: Record<ListedState, string> = {
  waiting: "Waiting on you",
  failed: "Stopped with an error",
  working: "Working",
  review: "Ready for review",
  idle: "Not running",
};

export interface ProjectListActions {
  readonly activeThreadKey: string | null;
  readonly onOpenChat: (ref: ScopedThreadRef) => void;
  readonly onChatMenu: (
    ref: ScopedThreadRef,
    position: { x: number; y: number },
    thread: EnvironmentThreadShell,
  ) => void;
  /** Opens the Project chat, or starts it when the project has none yet. */
  readonly onOpenProject: (project: ListedProject<SidebarProjectSnapshot>) => void;
  readonly onProjectMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    startRename: () => void,
  ) => void;
  readonly onRenameProject: (group: SidebarProjectSnapshot, title: string) => void;
  readonly onNewChat: (project: ListedProject<SidebarProjectSnapshot>) => void;
  readonly renamingKey: string | null;
  readonly onRename: (ref: ScopedThreadRef, title: string, originalTitle: string) => void;
  readonly onCancelRename: () => void;
}

function RenameField(props: {
  readonly label: string;
  readonly title: string;
  readonly onDone: (title: string) => void;
  readonly onCancel: () => void;
}) {
  const [title, setTitle] = useState(props.title);
  // Enter and Escape remove the field, which also blurs it.
  const closed = useRef(false);
  const close = (save: boolean) => {
    if (closed.current) return;
    closed.current = true;
    if (save) props.onDone(title);
    else props.onCancel();
  };
  return (
    <Input
      autoFocus
      size="sm"
      aria-label={props.label}
      value={title}
      onChange={(event) => setTitle(event.currentTarget.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => close(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") close(true);
        if (event.key === "Escape") close(false);
      }}
    />
  );
}

function ChatRow(props: {
  readonly chat: ListedChat;
  readonly helper?: boolean;
  readonly actions: ProjectListActions;
}) {
  const { chat, helper = false, actions } = props;
  const ref = scopeThreadRef(chat.thread.environmentId, chat.thread.id);
  const active = actions.activeThreadKey === scopedThreadKey(ref);
  const rowRef = useRef<HTMLDivElement>(null);
  const touch = useRowTouchGestures({
    rowRef,
    revealRef: rowRef,
    canSwipe: false,
    onLongPress: (point) => actions.onChatMenu(ref, point, chat.thread),
    onSwipeCommit: () => {},
  });
  const busy = helper || chat.state !== "idle";
  if (actions.renamingKey === scopedThreadKey(ref)) {
    return (
      <li>
        <RenameField
          label="Chat title"
          title={chat.thread.title}
          onDone={(title) => actions.onRename(ref, title, chat.thread.title)}
          onCancel={actions.onCancelRename}
        />
      </li>
    );
  }
  return (
    <li>
      {/* Not a button element: the long press ignores touches that start on one. */}
      <div
        ref={rowRef}
        role="button"
        tabIndex={0}
        aria-current={active ? "page" : undefined}
        aria-label={
          busy ? `${chat.thread.title}, ${SPOKEN[chat.state].toLowerCase()}` : chat.thread.title
        }
        {...touch.handlers}
        onClick={() => actions.onOpenChat(ref)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          actions.onOpenChat(ref);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          if (touch.gesture.openedMenuWithin(1000)) return;
          actions.onChatMenu(ref, { x: event.clientX, y: event.clientY }, chat.thread);
        }}
        className={cn(
          "flex h-[30px] w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-row-hover",
          active && "bg-sidebar-row-active",
          TOUCH,
          FOCUS,
        )}
      >
        {busy ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  aria-hidden
                  className={cn("size-[7px] shrink-0 rounded-full", LISTED_DOT[chat.state])}
                />
              }
            />
            <TooltipPopup side="right">{SPOKEN[chat.state]}</TooltipPopup>
          </Tooltip>
        ) : null}
        <span className="min-w-0 flex-1 truncate">{chat.thread.title}</span>
        {chat.pullRequest === null ? null : (
          <span className="shrink-0 text-xs text-sidebar-muted-foreground tabular-nums">
            #{chat.pullRequest}
          </span>
        )}
      </div>
    </li>
  );
}

function Fold(props: {
  readonly label: string;
  readonly count: number;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex items-center">
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className={cn(
          "flex h-[30px] min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-sm text-sidebar-muted-foreground transition-colors hover:text-sidebar-foreground",
          TOUCH,
          FOCUS,
        )}
      >
        <ChevronRightIcon
          aria-hidden
          className={cn("size-3.5 shrink-0", props.open && "rotate-90")}
        />
        {props.label}
        {props.open ? null : <span className="tabular-nums">{props.count}</span>}
      </button>
      {props.action}
    </div>
  );
}

/** The user's own chats, newest first, with the long tail behind one button. */
function ChatRows(props: {
  readonly chats: ReadonlyArray<ListedChat>;
  readonly helper?: boolean;
  readonly actions: ProjectListActions;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? props.chats : props.chats.slice(0, CHATS_SHOWN);
  const rest = props.chats.length - shown.length;
  return (
    <ul>
      {shown.map((chat) => (
        <ChatRow
          key={`${chat.thread.environmentId}:${chat.thread.id}`}
          chat={chat}
          helper={props.helper ?? false}
          actions={props.actions}
        />
      ))}
      {rest > 0 ? (
        <li>
          <button
            type="button"
            onClick={() => setAll(true)}
            className={cn(
              "h-[30px] w-full cursor-pointer rounded-md px-2.5 text-left text-sm text-sidebar-muted-foreground transition-colors hover:text-sidebar-foreground",
              TOUCH,
              FOCUS,
            )}
          >
            Show more
          </button>
        </li>
      ) : null}
    </ul>
  );
}

function ProjectItem(props: {
  readonly project: ListedProject<SidebarProjectSnapshot>;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly actions: ProjectListActions;
}) {
  const { project, open, actions } = props;
  const { group, projectChat } = project;
  const chatsActive = project.chats.some(
    ({ thread }) =>
      scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === actions.activeThreadKey,
  );
  const [chatsOpen, setChatsOpen] = useState<boolean | null>(null);
  const [olderOpen, setOlderOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  // Without a Project chat the user's own chats are all there is, so they start open.
  const showChats = chatsOpen ?? (projectChat === null || chatsActive);
  const active =
    projectChat !== null &&
    scopedThreadKey(scopeThreadRef(projectChat.environmentId, projectChat.id)) ===
      actions.activeThreadKey;
  return (
    <li>
      {renaming ? (
        <div className="flex min-h-12 items-center">
          <RenameField
            label="Project name"
            title={group.displayName}
            onDone={(title) => {
              setRenaming(false);
              actions.onRenameProject(group, title);
            }}
            onCancel={() => setRenaming(false)}
          />
        </div>
      ) : (
        <div
          className={cn(
            "flex min-h-12 items-center rounded-lg transition-colors hover:bg-sidebar-row-hover motion-reduce:transition-none",
            active && "bg-sidebar-row-active hover:bg-sidebar-row-active",
          )}
          onContextMenu={(event) => {
            event.preventDefault();
            actions.onProjectMenu(group, { x: event.clientX, y: event.clientY }, () =>
              setRenaming(true),
            );
          }}
        >
          <button
            type="button"
            aria-current={active ? "page" : undefined}
            onClick={() => actions.onOpenProject(project)}
            className={cn(
              "flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg pl-2 text-left",
              FOCUS,
            )}
          >
            <span
              aria-hidden
              className="grid size-7 shrink-0 place-items-center rounded-md bg-surface-raised"
            >
              <ProjectFavicon project={group} className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-sidebar-foreground">
                {group.displayName}
              </span>
              {project.line === null ? null : (
                <span className={cn("block truncate text-xs", TEXT[project.state])}>
                  {project.line}
                </span>
              )}
            </span>
          </button>
          <Tip text={open ? "Hide chats" : "Show chats"}>
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? `Fold ${group.displayName}` : `Show chats in ${group.displayName}`}
              onClick={props.onToggle}
              className={cn(
                "grid h-12 w-8 shrink-0 cursor-pointer place-items-center rounded-lg text-sidebar-muted-foreground transition-colors hover:text-sidebar-foreground max-sm:w-11 pointer-coarse:w-11",
                FOCUS,
              )}
            >
              <ChevronRightIcon aria-hidden className={cn("size-3.5", open && "rotate-90")} />
            </button>
          </Tip>
        </div>
      )}
      {open ? (
        <div className="pt-0.5 pb-1.5 pl-6">
          {project.helpers.length > 0 ? (
            <ul aria-label={`Helpers in ${group.displayName}`}>
              {project.helpers.map((helper) => (
                <ChatRow key={helper.thread.id} chat={helper} helper actions={actions} />
              ))}
            </ul>
          ) : null}
          {project.olderHelpers.length > 0 ? (
            <>
              <Fold
                label="Older helpers"
                count={project.olderHelpers.length}
                open={olderOpen}
                onToggle={() => setOlderOpen(!olderOpen)}
              />
              {olderOpen ? (
                <ChatRows chats={project.olderHelpers} helper actions={actions} />
              ) : null}
            </>
          ) : null}
          <Fold
            label="My chats"
            count={project.chats.length}
            open={showChats}
            onToggle={() => setChatsOpen(!showChats)}
            action={
              <Tip text="New chat in this project">
                <button
                  type="button"
                  aria-label={`New chat in ${group.displayName}`}
                  onClick={() => actions.onNewChat(project)}
                  className={cn(
                    "grid size-[30px] shrink-0 cursor-pointer place-items-center rounded-md text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground max-sm:size-11 pointer-coarse:size-11",
                    FOCUS,
                  )}
                >
                  <PlusIcon aria-hidden className="size-3.5" />
                </button>
              </Tip>
            }
          />
          {showChats ? <ChatRows chats={project.chats} actions={actions} /> : null}
        </div>
      ) : null}
    </li>
  );
}

/** The sidebar's Projects view. The full chat list stays one tab away, unchanged. */
export function ProjectList(props: {
  readonly projects: ReadonlyArray<ListedProject<SidebarProjectSnapshot>>;
  readonly loose: ReadonlyArray<ListedChat>;
  /** Whether each project is open; a project the user never touched is open while it is in use. */
  readonly openByKey: Readonly<Record<string, boolean>>;
  readonly onOpenChange: (key: string, open: boolean) => void;
  readonly actions: ProjectListActions;
}) {
  const { projects, loose, actions } = props;
  if (projects.length + loose.length === 0) {
    return <p className="px-2 py-3 text-sm text-sidebar-muted-foreground">No projects yet</p>;
  }
  const holdsActive = (project: ListedProject<SidebarProjectSnapshot>) =>
    actions.activeThreadKey !== null &&
    [
      ...(project.projectChat ? [project.projectChat] : []),
      ...[...project.helpers, ...project.olderHelpers, ...project.chats].map((c) => c.thread),
    ].some(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) ===
        actions.activeThreadKey,
    );
  return (
    <nav aria-label="Projects">
      <ul className="flex flex-col">
        {projects.map((project) => {
          const key = project.group.projectKey;
          const open = props.openByKey[key] ?? holdsActive(project);
          return (
            <ProjectItem
              key={key}
              project={project}
              open={open}
              onToggle={() => props.onOpenChange(key, !open)}
              actions={actions}
            />
          );
        })}
      </ul>
      {loose.length > 0 ? (
        <section aria-label="Chats with no project" className="mt-2.5">
          <h3 className="flex h-8 items-center gap-1.5 px-2 font-sans text-xs font-semibold text-sidebar-muted-foreground">
            No project
          </h3>
          <ChatRows chats={loose} actions={actions} />
        </section>
      ) : null}
    </nav>
  );
}
