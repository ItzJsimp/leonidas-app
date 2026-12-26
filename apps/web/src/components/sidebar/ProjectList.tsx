import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { CheckIcon } from "lucide-react";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { ProjectFavicon } from "../ProjectFavicon";
import { useRowTouchGestures } from "../Sidebar.touch";
import { ThreadHoverCard, ThreadHoverCardPopup } from "../ThreadHoverCard";
import { ThreadPullRequestsMiniList } from "../ThreadStatusIndicators";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { threadTimeLabel } from "./LeoSidebarThreadRow";
import {
  chatRowState,
  type ChatRowState,
  type ListedChat,
  type ListedProject,
  type ListedState,
} from "./projectList.logic";

const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none";
/** The newest few. The full chat list, with search and the archive, sits behind "Show more". */
const CHATS_SHOWN = 4;
const PROJECTS_SHOWN = 8;
const ROW =
  "flex h-8 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-md px-2 text-left text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-row-hover max-sm:h-11 pointer-coarse:h-11";
const QUIET_ROW = cn(ROW, FOCUS, "text-sidebar-muted-foreground hover:text-sidebar-foreground");

export const LISTED_DOT: Record<ListedState, string> = {
  waiting: "bg-warning",
  failed: "bg-error",
  working: "bg-state",
  review: "bg-success",
  idle: "bg-muted-foreground/60",
};
const CHAT_STATE: Record<
  Exclude<ChatRowState, "seen" | "none">,
  { label: string; tone: string }
> = {
  needsYou: { label: "Needs you", tone: "text-warning-foreground" },
  failed: { label: "Failed", tone: "text-error-foreground" },
  limited: { label: "Limited", tone: "text-warning-foreground" },
  working: { label: "Working", tone: "text-state-text" },
  waiting: { label: "Waiting", tone: "text-sidebar-muted-foreground" },
  done: { label: "Done", tone: "text-sidebar-foreground" },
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
  /** When the user last opened a chat, so a finished one can say Done until then. */
  readonly lastVisitedAt: (thread: EnvironmentThreadShell) => string | undefined;
  /** Shown on hover: the project of a chat, and the account that runs it. */
  readonly describe: (thread: EnvironmentThreadShell) => {
    readonly project: string | null;
    readonly account: string | null;
  };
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

function ChatState({ state }: { readonly state: ChatRowState }) {
  if (state === "none") return null;
  if (state === "seen")
    return (
      <CheckIcon
        role="img"
        aria-label="Done"
        className="size-3.5 shrink-0 text-sidebar-muted-foreground"
      />
    );
  const { label, tone } = CHAT_STATE[state];
  return <span className={cn("shrink-0 text-xs", tone)}>{label}</span>;
}

function ChatRow(props: {
  readonly thread: EnvironmentThreadShell;
  readonly actions: ProjectListActions;
}) {
  const { thread, actions } = props;
  const ref = scopeThreadRef(thread.environmentId, thread.id);
  const active = actions.activeThreadKey === scopedThreadKey(ref);
  const rowRef = useRef<HTMLDivElement>(null);
  const touch = useRowTouchGestures({
    rowRef,
    revealRef: rowRef,
    canSwipe: false,
    onLongPress: (point) => actions.onChatMenu(ref, point, thread),
    onSwipeCommit: () => {},
  });
  if (actions.renamingKey === scopedThreadKey(ref)) {
    return (
      <li>
        <RenameField
          label="Chat title"
          title={thread.title}
          onDone={(title) => actions.onRename(ref, title, thread.title)}
          onCancel={actions.onCancelRename}
        />
      </li>
    );
  }
  const { project, account } = actions.describe(thread);
  return (
    <li>
      <Tooltip>
        <TooltipTrigger
          render={
            // Not a button element: the long press ignores touches that start on one.
            <div
              ref={rowRef}
              role="button"
              tabIndex={0}
              aria-current={active ? "page" : undefined}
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
                actions.onChatMenu(ref, { x: event.clientX, y: event.clientY }, thread);
              }}
              className={cn(ROW, FOCUS, "gap-2", active && "bg-sidebar-row-active")}
            />
          }
        >
          <span className="min-w-0 flex-1 truncate">{thread.title}</span>
          <ChatState state={chatRowState(thread, actions.lastVisitedAt(thread))} />
          <span className="min-w-6.5 shrink-0 text-right text-xs text-sidebar-muted-foreground tabular-nums">
            {threadTimeLabel(thread)}
          </span>
        </TooltipTrigger>
        <ThreadHoverCardPopup side="right" align="start" sideOffset={8}>
          <ThreadHoverCard
            title={thread.title}
            footer={
              thread.pullRequests.length > 0 ? (
                <ThreadPullRequestsMiniList pullRequests={thread.pullRequests} />
              ) : null
            }
          >
            {project ? <span className="truncate">{project}</span> : null}
            {thread.branch ? <span className="truncate">{thread.branch}</span> : null}
            {account ? <span className="truncate">{account}</span> : null}
          </ThreadHoverCard>
        </ThreadHoverCardPopup>
      </Tooltip>
    </li>
  );
}

function ProjectRow(props: {
  readonly project: ListedProject<SidebarProjectSnapshot>;
  readonly active: boolean;
  readonly actions: ProjectListActions;
}) {
  const { project, active, actions } = props;
  const { group } = project;
  const [renaming, setRenaming] = useState(false);
  if (renaming) {
    return (
      <li>
        <RenameField
          label="Project name"
          title={group.displayName}
          onDone={(title) => {
            setRenaming(false);
            actions.onRenameProject(group, title);
          }}
          onCancel={() => setRenaming(false)}
        />
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        onClick={() => actions.onOpenProject(project)}
        onContextMenu={(event) => {
          event.preventDefault();
          actions.onProjectMenu(group, { x: event.clientX, y: event.clientY }, () =>
            setRenaming(true),
          );
        }}
        className={cn(ROW, FOCUS, active && "bg-sidebar-row-active")}
      >
        <ProjectFavicon project={group} className="size-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{group.displayName}</span>
        {project.state === "waiting" ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <span
                  role="img"
                  aria-label="Needs you"
                  className="size-2 shrink-0 rounded-full bg-warning"
                />
              }
            />
            <TooltipPopup side="right">Needs you</TooltipPopup>
          </Tooltip>
        ) : null}
      </button>
    </li>
  );
}

function Heading({ children }: { readonly children: string }) {
  return (
    <h2 className="flex h-7 items-center px-2 font-sans text-xs font-semibold text-sidebar-muted-foreground">
      {children}
    </h2>
  );
}

/** The main column's lists: the projects, then the newest chats that belong to none of them. */
export function ProjectList(props: {
  readonly projects: ReadonlyArray<ListedProject<SidebarProjectSnapshot>>;
  readonly loose: ReadonlyArray<ListedChat>;
  /** Nothing has arrived yet, so nothing can be said about what the user has. */
  readonly loading: boolean;
  /** More chats exist than this list can show: the ones inside projects, and the archive. */
  readonly hasOtherChats: boolean;
  readonly onShowAllChats: () => void;
  readonly actions: ProjectListActions;
}) {
  const { projects, loose, actions } = props;
  const [allProjects, setAllProjects] = useState(false);
  if (props.loading && projects.length + loose.length === 0) {
    return (
      <div role="status" aria-label="Loading your projects and chats" className="px-2 pt-7">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex h-8 items-center gap-2.5">
            <Skeleton className="size-4" shape="card" />
            <Skeleton className="h-3.5 w-32" />
          </div>
        ))}
      </div>
    );
  }
  const isActive = (project: ListedProject<SidebarProjectSnapshot>) =>
    actions.activeThreadKey !== null &&
    [
      project.projectChat,
      ...[...project.helpers, ...project.chats].map((chat) => chat.thread),
    ].some(
      (thread) =>
        thread !== null &&
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) ===
          actions.activeThreadKey,
    );
  // The open project stays in view, also when it sits below the cut.
  const shown = projects.filter(
    (project, index) => allProjects || index < PROJECTS_SHOWN || isActive(project),
  );
  return (
    <div className="flex flex-col gap-3.5">
      {projects.length > 0 ? (
        <section aria-label="Projects">
          <Heading>Projects</Heading>
          <ul>
            {shown.map((project) => (
              <ProjectRow
                key={project.group.projectKey}
                project={project}
                active={isActive(project)}
                actions={actions}
              />
            ))}
          </ul>
          {shown.length < projects.length ? (
            <button type="button" onClick={() => setAllProjects(true)} className={QUIET_ROW}>
              Show more
            </button>
          ) : null}
        </section>
      ) : null}
      {loose.length > 0 || props.hasOtherChats ? (
        <section aria-label="Chats">
          <Heading>Chats</Heading>
          <ul>
            {loose.slice(0, CHATS_SHOWN).map(({ thread }) => (
              <ChatRow
                key={`${thread.environmentId}:${thread.id}`}
                thread={thread}
                actions={actions}
              />
            ))}
          </ul>
          {loose.length > CHATS_SHOWN || props.hasOtherChats ? (
            <button type="button" onClick={props.onShowAllChats} className={QUIET_ROW}>
              Show more
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
