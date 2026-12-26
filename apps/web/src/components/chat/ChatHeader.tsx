import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { sessionPillLabel } from "./handoffSessions.logic";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type ThreadId,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { ArrowRightLeftIcon, ChevronDownIcon, GitForkIcon } from "lucide-react";
import {
  memo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { isTrailingDoubleClick } from "../Sidebar.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { toastManager } from "../ui/toast";
import { useThreadActionMenu } from "~/hooks/useThreadActionMenu";
import { readLocalApi } from "~/localApi";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { readEnvironmentScope, useEnvironmentScope } from "../../state/session";
import { WorkspaceBreadcrumbText } from "../WorkspaceBreadcrumb";
import { cn } from "~/lib/utils";
import { useChatHeaderLeading } from "./ChatHeaderLeading";
import { LocalVmPanel } from "../localVm/LocalVmPanel";

interface ChatHeaderProps {
  /** The goal dialog; the title menu opens it through `onOpenGoal`. */
  goalControls?: ReactNode;
  /** The keep-warm menu, shown beside the title when the cache lasts long enough. */
  keepWarmControls?: ReactNode;
  /** Starts a handoff to a new chat. A phone starts it from the chat settings sheet. */
  onHandoff?: (() => void) | undefined;
  handoffDisabled?: boolean;
  /** The agent writes the handoff now. The new chat opens when it finishes. */
  handoffPending?: boolean;
  /** Sessions in this chat, counting each handoff. The pill shows from 2. */
  sessionCount?: number;
  hasGoal?: boolean;
  onOpenGoal?: (() => void) | undefined;
  /** True when this header's layout cluster also holds the bell and split toggle. */
  hostsShellCorner?: boolean;
  activeThreadEnvironmentId: EnvironmentId;
  activeThreadId: ThreadId;
  activeThreadTitle: string;
  /** The project's one Project chat: the header names the project, not its first message. */
  isProjectChat?: boolean;
  isServerThread: boolean;
  activeProject: EnvironmentProject | null;
  parentThreadLink: { threadId: ThreadId; title: string } | null;
  /** The newest light copy or fork of this chat, so the original links forward. */
  copyThreadLink?: { threadId: ThreadId; title: string } | null;
  onOpenThread: (threadId: ThreadId) => void;
  rightPanelOpen: boolean;
  /** The chat details panel is open beside the chat: center the title in the space left of it. */
  centerBesidePanel?: boolean;
  /** The header shares the title bar with the native window buttons. */
  nativeControlsInset?: boolean;
  onNewThreadInProject: () => void;
  onOpenProjectSettings?: (() => void) | undefined;
}

export function resolveRenameCommit(input: {
  readonly title: string;
  readonly originalTitle: string;
}): { action: "commit"; title: string } | { action: "reject-empty" } | { action: "noop" } {
  const trimmed = input.title.trim();
  if (trimmed.length === 0) return { action: "reject-empty" };
  if (trimmed === input.originalTitle) return { action: "noop" };
  return { action: "commit", title: trimmed };
}

// How long a click on the thread title waits before opening the action menu, so
// a double-click-to-rename can cancel it first. Only the native desktop menu
// needs this: it swallows input while open, so the wait must cover the OS
// double-click interval.
const TITLE_MENU_OPEN_DELAY_MS = 500;

// How wide the header must be for the Handoff icon, then for its word. A closed side panel leaves
// the layout buttons in the header, and the desktop app adds the window buttons, so both need more.
// Below the first limit the title needs the room: the chat memory card still has Handoff.
const HANDOFF_ROOM = {
  panel: {
    button: "hidden shrink-0 sm:@min-[12rem]/chat-header:inline-flex",
    label: "hidden @min-[26rem]/chat-header:inline",
  },
  plain: {
    button: "hidden shrink-0 sm:@min-[26rem]/chat-header:inline-flex",
    label: "hidden @min-[40rem]/chat-header:inline",
  },
  native: {
    button: "hidden shrink-0 sm:@min-[35rem]/chat-header:inline-flex",
    label: "hidden @min-[49rem]/chat-header:inline",
  },
};

export const ChatHeader = memo(function ChatHeader({
  activeThreadEnvironmentId,
  activeThreadId,
  activeThreadTitle,
  isProjectChat = false,
  isServerThread,
  activeProject,
  parentThreadLink,
  copyThreadLink = null,
  onOpenThread,
  rightPanelOpen,
  centerBesidePanel = false,
  nativeControlsInset = false,
  onNewThreadInProject,
  onOpenProjectSettings,
  goalControls,
  keepWarmControls,
  sessionCount = 1,
  onHandoff,
  handoffDisabled = false,
  handoffPending = false,
  hasGoal = false,
  onOpenGoal,
  hostsShellCorner = false,
}: ChatHeaderProps) {
  const leading = useChatHeaderLeading();
  const activeProjectName = activeProject?.isScratch
    ? "No project"
    : (activeProject?.title ?? null);
  const activeProjectCwd = activeProject?.workspaceRoot ?? null;
  const [aiDesktopOpen, setAiDesktopOpen] = useState(false);
  const activeThreadRef = scopeThreadRef(activeThreadEnvironmentId, activeThreadId);
  const canOperateThread = useEnvironmentScope(
    activeThreadEnvironmentId,
    AuthOrchestrationOperateScope,
  );
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const [renaming, setRenaming] = useState<{
    threadId: ThreadId;
    environmentId: EnvironmentId;
    title: string;
  } | null>(null);
  if (
    renaming !== null &&
    (renaming.threadId !== activeThreadId ||
      renaming.environmentId !== activeThreadEnvironmentId ||
      !canOperateThread)
  ) {
    setRenaming(null);
  }
  const renamingTitle =
    canOperateThread &&
    renaming?.threadId === activeThreadId &&
    renaming.environmentId === activeThreadEnvironmentId
      ? renaming.title
      : null;
  const renameCommittedRef = useRef(false);
  const startRename = () => {
    if (
      !isServerThread ||
      !readEnvironmentScope(activeThreadEnvironmentId, AuthOrchestrationOperateScope)
    )
      return;
    renameCommittedRef.current = false;
    setRenaming({
      environmentId: activeThreadEnvironmentId,
      threadId: activeThreadId,
      title: activeThreadTitle,
    });
  };
  const commitRename = (title: string) => {
    setRenaming(null);
    if (!readEnvironmentScope(activeThreadEnvironmentId, AuthOrchestrationOperateScope)) return;
    const resolution = resolveRenameCommit({ title, originalTitle: activeThreadTitle });
    if (resolution.action === "reject-empty") {
      toastManager.add({ type: "warning", title: "The chat name cannot be empty. Type a name." });
      return;
    }
    if (resolution.action === "noop") return;
    void updateThreadMetadata({
      environmentId: activeThreadEnvironmentId,
      input: { threadId: activeThreadId, title: resolution.title },
    }).then((result) => {
      if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
        const error = squashAtomCommandFailure(result);
        toastManager.add({
          type: "error",
          title: "Failed to rename thread",
          description: error instanceof Error ? error.message : "An error occurred.",
        });
      }
    });
  };
  const { openMenu, closeMenu } = useThreadActionMenu({
    threadRef: isServerThread ? activeThreadRef : null,
    projectCwd: activeProjectCwd,
    onStartRename: startRename,
    header: {
      projectName: activeProjectName,
      parentTitle: parentThreadLink?.title ?? null,
      hasGoal: onOpenGoal ? hasGoal : null,
      aiDesktopOpen: isServerThread ? aiDesktopOpen : null,
      onAction: (action) => {
        if (action === "open-parent-chat" && parentThreadLink) {
          onOpenThread(parentThreadLink.threadId);
        } else if (action === "new-chat-in-project") onNewThreadInProject();
        else if (action === "goal") onOpenGoal?.();
        else if (action === "ai-desktop") setAiDesktopOpen((open) => !open);
      },
    },
  });
  const titleButtonRef = useRef<HTMLButtonElement | null>(null);
  const titleMenuTimerRef = useRef<number | null>(null);
  const cancelPendingTitleMenu = () => {
    if (titleMenuTimerRef.current === null) return;
    clearTimeout(titleMenuTimerRef.current);
    titleMenuTimerRef.current = null;
  };
  useEffect(
    () => () => {
      if (titleMenuTimerRef.current === null) return;
      clearTimeout(titleMenuTimerRef.current);
      titleMenuTimerRef.current = null;
    },
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A pending title menu belongs to the thread that was clicked, so switching threads drops it.
    [activeThreadEnvironmentId, activeThreadId],
  );
  const openTitleMenuNow = () => {
    cancelPendingTitleMenu();
    const rect = titleButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    openMenu({ x: rect.left, y: rect.bottom + 4 });
  };
  const openMenuFromTitle = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (isTrailingDoubleClick(event.detail)) return;
    const clickedChevron =
      (event.target as HTMLElement).closest("[data-thread-title-chevron]") !== null;
    if (event.detail === 0 || clickedChevron || window.desktopBridge === undefined) {
      openTitleMenuNow();
      return;
    }
    cancelPendingTitleMenu();
    titleMenuTimerRef.current = window.setTimeout(() => {
      titleMenuTimerRef.current = null;
      openTitleMenuNow();
    }, TITLE_MENU_OPEN_DELAY_MS);
  };
  const handleTitleDoubleClick = (event: ReactMouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("[data-thread-title-chevron]") !== null) return;
    cancelPendingTitleMenu();
    closeMenu();
    startRename();
  };
  const handleHeaderContextMenu = (event: ReactMouseEvent) => {
    if (renamingTitle !== null) return;
    if (!isServerThread && onOpenProjectSettings === undefined) return;
    cancelPendingTitleMenu();
    event.preventDefault();
    if (!isServerThread) {
      const api = readLocalApi();
      if (!api) return;
      void api.contextMenu
        .show([{ id: "project-settings", label: "Project settings", icon: "settings" }], {
          x: event.clientX,
          y: event.clientY,
        })
        .then((action) => {
          if (action === "project-settings") onOpenProjectSettings?.();
        });
      return;
    }
    openMenu({ x: event.clientX, y: event.clientY });
  };
  const handleRenameKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Enter") {
      renameCommittedRef.current = true;
      commitRename(event.currentTarget.value);
    } else if (event.key === "Escape") {
      renameCommittedRef.current = true;
      setRenaming(null);
    }
  };
  const handoffRoom =
    HANDOFF_ROOM[
      rightPanelOpen || centerBesidePanel ? "panel" : nativeControlsInset ? "native" : "plain"
    ];
  return (
    <>
      <div
        // Three columns: leading controls, the title, and room for the fixed layout cluster.
        // The equal side columns center the title on the chat axis; a long title moves aside.
        className={cn(
          "@container/chat-header grid min-w-0 flex-1 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(var(--chat-header-end-guard),1fr)] items-center gap-1",
          // A phone spans the whole screen width, so a short title sits on the screen centre, not the
          // centre of the space beside the menu button. The menu button keeps its own column.
          "max-sm:-ms-(--workspace-titlebar-content-left) max-sm:w-[calc(100%+var(--workspace-titlebar-content-left)+var(--workspace-gutter-end))] max-sm:flex-none max-sm:grid-cols-[minmax(var(--workspace-titlebar-content-left),1fr)_minmax(0,auto)_minmax(var(--chat-header-end-guard),1fr)]",
          // The fixed layout cluster: at most six buttons (layout menu, details, terminal, side panel,
          // split, bell), and project settings in a Project chat.
          // Phones drop the pane-layout, terminal and memory buttons: details, side panel and New chat remain.
          rightPanelOpen
            ? "[--chat-header-cluster:0px]"
            : hostsShellCorner
              ? isProjectChat
                ? "[--chat-header-cluster:16.25rem] max-sm:[--chat-header-cluster:8.5rem]"
                : "[--chat-header-cluster:14rem] max-sm:[--chat-header-cluster:8.5rem]"
              : isProjectChat
                ? "[--chat-header-cluster:13.25rem] max-sm:[--chat-header-cluster:8.5rem]"
                : "[--chat-header-cluster:11rem] max-sm:[--chat-header-cluster:8.5rem]",
        )}
        style={
          {
            "--chat-header-reserve": centerBesidePanel
              ? "calc(var(--thread-details-panel-width) + 0.75rem)"
              : "0px",
            "--chat-header-end-guard": `max(0px, calc(var(--chat-header-cluster) + ${
              nativeControlsInset ? "var(--workspace-native-controls-inset)" : "0px"
            } - var(--chat-header-reserve)))`,
            marginInlineEnd: "var(--chat-header-reserve)",
          } as CSSProperties
        }
        onContextMenu={handleHeaderContextMenu}
      >
        <div className="flex min-w-0 items-center gap-1 justify-self-start">{leading}</div>
        <div className="flex min-w-0 items-center gap-1">
          {/* Sized to the text, so the empty header around it still drags the window. */}
          <div className="flex min-w-0 items-center text-sm font-medium text-foreground">
            {renamingTitle !== null ? (
              <input
                autoFocus
                aria-label="Chat name"
                className="w-80 max-w-full min-w-0 rounded-sm bg-transparent px-1 text-sm font-medium text-foreground outline-none ring-1 ring-inset ring-ring/50 focus:ring-ring"
                defaultValue={renamingTitle}
                onBlur={(event) => {
                  if (renameCommittedRef.current) return;
                  // Focus landing on a navigation button means the rename was
                  // abandoned, so discard it rather than persisting a half-draft.
                  if (
                    event.relatedTarget instanceof HTMLElement &&
                    event.relatedTarget.closest("button")
                  ) {
                    setRenaming(null);
                    return;
                  }
                  commitRename(event.currentTarget.value);
                }}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={handleRenameKeyDown}
              />
            ) : isServerThread ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      ref={titleButtonRef}
                      type="button"
                      aria-label={`Open chat actions for ${activeThreadTitle}`}
                      aria-haspopup="menu"
                      onClick={openMenuFromTitle}
                      onDoubleClick={canOperateThread ? handleTitleDoubleClick : undefined}
                      onBlur={cancelPendingTitleMenu}
                      // The start inset matches the hover chevron, so the visible title sits on the chat axis.
                      className="group/thread-title relative touch-hit inline-flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-sm ps-5.5 pe-1 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    />
                  }
                >
                  <h2 className="min-w-0 font-display">
                    {isProjectChat && activeProjectName ? (
                      <span className="flex min-w-0 items-baseline gap-2">
                        <WorkspaceBreadcrumbText>{activeProjectName}</WorkspaceBreadcrumbText>
                        <span className="shrink-0 font-sans text-sm font-normal text-muted-foreground max-sm:hidden">
                          Project Chat
                        </span>
                      </span>
                    ) : (
                      <WorkspaceBreadcrumbText>{activeThreadTitle}</WorkspaceBreadcrumbText>
                    )}
                  </h2>
                  <ChevronDownIcon
                    aria-hidden
                    data-thread-title-chevron
                    className="size-3.5 shrink-0 text-muted-foreground opacity-0 pointer-coarse:opacity-100 transition-opacity group-hover/thread-title:opacity-100 group-focus-visible/thread-title:opacity-100"
                  />
                </TooltipTrigger>
                <TooltipPopup side="bottom">
                  {activeProjectName
                    ? `${activeThreadTitle} in ${activeProjectName}`
                    : activeThreadTitle}
                </TooltipPopup>
              </Tooltip>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <h2 aria-label={activeThreadTitle} className="min-w-0 px-1 font-display" />
                  }
                >
                  <WorkspaceBreadcrumbText>{activeThreadTitle}</WorkspaceBreadcrumbText>
                </TooltipTrigger>
                <TooltipPopup side="bottom">
                  {activeProjectName
                    ? `${activeThreadTitle} in ${activeProjectName}`
                    : activeThreadTitle}
                </TooltipPopup>
              </Tooltip>
            )}
          </div>

          {sessionPillLabel(sessionCount) ? (
            <Badge
              variant="solid-info"
              size="chip"
              className="shrink-0"
              aria-label={sessionPillLabel(sessionCount)!}
              data-session-pill
            >
              {/* A phone header has no room for the words. */}
              <span className="sm:hidden">
                S{sessionCount}/{sessionCount}
              </span>
              <span className="max-sm:hidden">{sessionPillLabel(sessionCount)}</span>
            </Badge>
          ) : null}
          {copyThreadLink ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 text-muted-foreground text-xs hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    aria-label="Open the copy of this chat"
                    onClick={() => onOpenThread(copyThreadLink.threadId)}
                  />
                }
              >
                <GitForkIcon aria-hidden className="size-3" />
                <span className="max-sm:hidden">Copy</span>
              </TooltipTrigger>
              <TooltipPopup side="bottom">{copyThreadLink.title}</TooltipPopup>
            </Tooltip>
          ) : null}
          {onHandoff ? (
            <span className={handoffRoom.button}>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      size="compact"
                      variant="ghost-muted"
                      aria-label={handoffPending ? "Writing handoff" : "Handoff"}
                      disabled={handoffDisabled || handoffPending}
                      onClick={onHandoff}
                    />
                  }
                >
                  {handoffPending ? <Spinner size="sm" /> : <ArrowRightLeftIcon aria-hidden />}
                  <span className={handoffRoom.label}>
                    {handoffPending ? "Writing" : "Handoff"}
                  </span>
                </TooltipTrigger>
                <TooltipPopup side="bottom">
                  {handoffPending
                    ? "The new chat opens when the handoff is written"
                    : "Write a handoff and open a new chat with it"}
                </TooltipPopup>
              </Tooltip>
            </span>
          ) : null}
          {/* Callers key both by thread. A fragment each keeps equal keys from being siblings. */}
          <>{goalControls}</>
          <>{keepWarmControls}</>
        </div>
        <span aria-hidden />
      </div>
      {/* Fixed to the window, so it stays outside the header's size container. */}
      {isServerThread && aiDesktopOpen ? (
        <LocalVmPanel
          key={`${activeThreadEnvironmentId}:${activeThreadId}`}
          environmentId={activeThreadEnvironmentId}
          threadId={activeThreadId}
          onClose={() => setAiDesktopOpen(false)}
        />
      ) : null}
    </>
  );
});
