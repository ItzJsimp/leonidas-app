import { setThreadChangeRequestSnapshot } from "./ThreadStatusIndicators";
import { ThreadContextDragGhost } from "./chat/ThreadContextDragGhost";
import { queueThreadFind } from "./chat/threadFindIntent";
import {
  dropThreadContext,
  endThreadContextDrag,
  moveThreadContextDrag as moveThreadContextDragGhost,
} from "./chat/threadContextDrag";
import { discardComposerDraft } from "../lib/discardComposerDraft";
import { requestCustomSnooze } from "./customSnoozeStore";

import { useAtomValue } from "@effect/atom-react";

import * as Schema from "effect/Schema";
import {
  DndContext,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Modifier,
} from "@dnd-kit/core";
import { SortableContext } from "@dnd-kit/sortable";
import { restrictToFirstScrollableAncestor, restrictToVerticalAxis } from "@dnd-kit/modifiers";

import {
  canSnooze,
  effectiveSnoozed,
  threadWokeAt,
} from "@t3tools/client-runtime/state/thread-settled";
import { createInboxReturnTracker } from "@t3tools/client-runtime/state/thread-inbox";

import { sortSettledThreads } from "@t3tools/client-runtime/state/thread-sort";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import {
  threadRuntimeCanArchive,
  type EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import {
  parseScopedThreadKey,
  scopeProjectRef,
  scopeThreadRef,
  scopedThreadKey,
} from "@t3tools/client-runtime/environment";
import {
  AuthOrchestrationOperateScope,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";

import { ChevronDownIcon, CheckIcon, FolderIcon, PlusIcon, SettingsIcon } from "lucide-react";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { useParams, useRouter } from "@tanstack/react-router";

import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";
import { isElectron } from "../env";
import {
  resolveShortcutCommand,
  shortcutLabelForCommand,
  shouldShowThreadJumpHintsForModifiers,
  threadJumpCommandForIndex,
  threadJumpIndexFromCommand,
  threadTraversalDirectionFromCommand,
} from "../keybindings";
import { useShortcutModifierState } from "../shortcutModifierState";
import { isTerminalFocused } from "../lib/terminalFocus";
import { isModelPickerOpen } from "../modelPickerVisibility";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { rowsAfter, toggleGroupWithMotion } from "~/lib/collapseMotion";
import { isMacPlatform } from "~/lib/utils";

import { readLocalApi } from "../localApi";
import { useSidebarPendingFileDropStore } from "../sidebarPendingFileDropStore";
import { getProjectOrderKey, selectProjectGroupingSettings } from "../logicalProject";
import {
  buildSidebarProjectSnapshots,
  projectGroupsSpanEnvironments,
  type SidebarProjectSnapshot,
} from "../sidebarProjectGrouping";
import { legacyProjectCwdPreferenceKey, useUiStateStore } from "../uiStateStore";
import {
  getThreadKeysToDeselectAfterDelete,
  useThreadSelectionStore,
} from "../threadSelectionStore";
import { useAcknowledgeThreadWoke, useThreadActions } from "../hooks/useThreadActions";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import { useTerminalFocus } from "../hooks/useTerminalFocus";
import {
  afterNextPaint,
  pendingThreadNavigation,
  setPendingThreadNavigation,
} from "./sidebar/pendingThreadNavigation";
import { isCommandPaletteOpen, openCommandPalette } from "../commandPaletteBus";
import { startNewThreadFromContext } from "../lib/chatThreadActions";
import { useClientSettings, useUpdateClientSettings } from "../hooks/useSettings";
import { useCopyToClipboard } from "../hooks/useCopyToClipboard";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { useScratchProject } from "../hooks/useScratchProject";
import { allReachableShellsLiveAtom } from "../state/shell";
import { useNowMinute } from "../hooks/useNowMinute";
import {
  useEnvironmentIdentities,
  useEnvironmentMachines,
  usePrimaryEnvironmentId,
} from "../state/environments";
import {
  readThreadShell,
  useAllEnvironmentProjectSnapshotsReady,
  useProjects,
  useThreadShells,
} from "../state/entities";
import { environmentServerConfigsAtom, primaryServerKeybindingsAtom } from "../state/server";

import { threadEnvironment } from "../state/threads";

import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { readEnvironmentScope } from "../state/session";
import {
  buildThreadRouteParams,
  resolveActiveThreadRouteRef,
  resolveThreadRouteTarget,
} from "../threadRoutes";
import { parseTimestampDate } from "../timestampFormat";
import type { SidebarThreadSummary } from "../types";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";

import { cn } from "~/lib/utils";
import { useTwoStateStore } from "~/components/twoState/twoStateStore";

import { ProjectEnvironmentBadge } from "./ProjectEnvironmentBadge";
import {
  buildDraftActionMenuItems,
  buildThreadActionMenuItems,
  threadActionRequiresOperate,
} from "./threadActionMenu.logic";
import { popOutThread } from "../threadPopoutActions";
import { closeThreadPopout, isThreadPoppedOut, threadPopoutsSupported } from "../threadPopoutStore";
import {
  applySidebarThreadDrop,
  filterSidebarV2VisibleThreads,
  buildBulkTitleRegenerationContextMenuItem,
  buildBulkUnpinContextMenuItem,
  deleteSelectedThreadEntries,
  filterSidebarProjectScopeItems,
  firstValidTimestampMs,
  hasUnseenCompletion,
  isSidebarNestedLinkClick,
  isSidebarSubagentShelfThread,
  isSidebarSubagentThread,
  isSidebarThreadCacheExpired,
  isSidebarThreadUnreadOrWoke,
  isSidebarThreadWorking,
  isTrailingDoubleClick,
  orderItemsByPreferredIds,
  planSidebarThreadDrop,
  reduceSidebarProjectScopeMenuState,
  resolveAdjacentThreadId,
  resolveSidebarSweepKeys,
  resolveSidebarDropTarget,
  resolveSidebarDropVerb,
  resolveSidebarThreadSection,
  resolveSidebarThreadStatus,
  floatThreadsNeedingUser,
  resolveThreadLastVisitedAt,
  shouldCreateNewThreadInCurrentProject,
  shouldNavigateAfterThreadPark,
  sidebarListItemId,
  sidebarThreadKeyAtY,
  sidebarThreadNeedsAttention,
  sortInboxThreadsByReturn,
  sortPinnedThreadsForSidebar,
  sortSidebarV2ProjectGroups,
  sortThreadsForSidebar,
  sortWorkingThreadsBySend,
  useThreadJumpHintVisibility,
  type SidebarListItem,
  resolveSidebarHeadingStatus,
  type SidebarSection,
  sidebarClockNow,
  addRecentSearch,
  threadActivityTimestamp,
} from "./Sidebar.logic";

import {
  createSidebarCollisionDetection,
  createSidebarSortingStrategy,
  restrictBelowSidebarLabel,
} from "./Sidebar.drag";
import { SidebarDragLifecycle, SidebarPointerSensor } from "./Sidebar.pointer";

import { createSidebarListMotion } from "./Sidebar.motion";
import { threadChangeRequestSnapshotsAtom } from "./ThreadStatusIndicators";
import {
  pickSnoozePreset,
  resolveSnoozePresets,
  snoozeWakeLabel,
  type SnoozePreset,
} from "./Sidebar.snooze";
import { ProjectFavicon } from "./ProjectFavicon";

import {
  deriveProviderEntriesByEnvironment,
  type ProviderInstanceEntry,
} from "../providerInstances";

import { openRegenerateTitleHint } from "./RegenerateTitleHintDialog";
import { stackedThreadToast, toastManager } from "./ui/toast";
import { Button } from "./ui/button";
import {
  Combobox,
  ComboboxEmpty,
  ComboboxSearchInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  useComboboxFilter,
} from "./ui/combobox";
import { SidebarContent, SidebarGroup, useSidebar } from "./ui/sidebar";
import { SidebarChromeFooter, SidebarChromeHeader } from "./sidebar/SidebarChrome";
import { openNewAiosProject } from "./workspace/newAiosProjectStore";
import { deleteProjectQuestion } from "./projectSettings/projectSettings.logic";
import { useProjectCommands } from "./projectSettings/useProjectCommands";
import { ColumnNav } from "./sidebar/ColumnNav";
import { ProjectList } from "./sidebar/ProjectList";
import { buildProjectList, projectHome } from "./sidebar/projectList.logic";
import { SidebarThreadHeader } from "./sidebar/SidebarThreadHeader";
import { scopeToWorkspace } from "./workspace/aiosWorkspace.logic";
import { useActiveAiosWorkspace } from "./workspace/useActiveAiosWorkspace";
import { groupSidebarThreads, sidebarStatusLane } from "./sidebar/sidebarView.logic";
import { useSidebarViewStore } from "./sidebar/sidebarViewStore";
import { useArchiveMerge } from "./sidebar/useArchiveMerge";
import { SidebarSearchFilters } from "./sidebar/SidebarSearchFilters";
import { useSidebarThreadSearch } from "./sidebar/useSidebarThreadSearch";
import { TooltipProvider } from "./ui/tooltip";

import { composerDraftHasUserContent, DraftId, useComposerDraftStore } from "../composerDraftStore";
import { userErrorToastFields } from "~/lib/userErrorToast";
import {
  SIDEBAR_DRAG_DISTANCE,
  SIDEBAR_DRAG_LABEL_HEIGHT,
  SidebarDragBoundary,
  SidebarGroupHeading,
  SidebarSectionHeader,
  SidebarSectionPlaceholder,
  type SidebarSweepAction,
  SortableThreadRow,
  type SortableThreadRowBag,
} from "./sidebar/LeoSidebarListMarkers";
import { SidebarSearchResultRow } from "./sidebar/SidebarSearchResultRow";
import { SidebarThreadRow } from "./sidebar/LeoSidebarThreadRow";
import { SidebarDraftBlock } from "./sidebar/LeoSidebarDraftBlock";
import { WorstCaseToggle } from "../dev/WorstCaseToggle";
import { EAGER_THREAD_ROWS, LazyThreadRow } from "./sidebar/LazyThreadRow";

// Settled-tail paging: recent history is the common lookup; the deep tail
// stays behind an explicit Show more.
const EMPTY_PROVIDER_ENTRIES: ReadonlyMap<string, ProviderInstanceEntry> = new Map();
// Collapsed shelves share one empty list so a route change alone does not
// give the sidebar list a new identity.
const EMPTY_THREADS: readonly EnvironmentThreadShell[] = [];

const SETTLED_TAIL_INITIAL_COUNT = 10;
const SETTLED_TAIL_PAGE_COUNT = 25;
// Fresh keys deliberately reset both shelves to collapsed for existing users.
const SETTLED_SHELF_EXPANDED_KEY = "t3code:sidebar:settled-expanded";
const SNOOZED_SHELF_EXPANDED_KEY = "t3code:sidebar:snoozed-expanded";
const WORKING_SHELF_EXPANDED_KEY = "t3code:sidebar:working-expanded";
// Open by default: the shelf only exists while a helper needs a look.
const SUBAGENTS_SHELF_EXPANDED_KEY = "t3code:sidebar:subagents-expanded";
const NEEDS_ATTENTION_ONLY_KEY = "t3code:sidebar:needs-attention-only";
const STARRED_ONLY_KEY = "t3code:sidebar:starred-only";
const RECENT_SEARCHES_KEY = "t3code:sidebar:recent-searches";
const DRAFTS_SHELF_EXPANDED_KEY = "t3code:sidebar:drafts-expanded";
const COLLAPSED_GROUP_IDS_KEY = "t3code:sidebar:collapsed-groups";

// Working beta: when this client saw each thread leave the Working shelf.
// Module scope keeps the inbox order across routes that unmount the sidebar.
const inboxReturns = createInboxReturnTracker();

function ProjectScopeRowIcon(props: { isSelected: boolean; children: ReactNode }) {
  return (
    <span className="relative flex shrink-0">
      {props.children}
      {props.isSelected ? (
        <span className="pointer-events-none absolute -right-1 -bottom-1 grid size-3 place-items-center rounded-full bg-primary ring-2 ring-popover">
          <CheckIcon className="size-2 text-primary-foreground" strokeWidth={4} aria-hidden />
        </span>
      ) : null}
    </span>
  );
}

function canOperateThreads(
  threads: ReadonlyArray<Pick<SidebarThreadSummary, "environmentId">>,
): boolean {
  return threads.every((thread) =>
    readEnvironmentScope(thread.environmentId, AuthOrchestrationOperateScope),
  );
}

function checkThreadOperations(
  threads: ReadonlyArray<Pick<SidebarThreadSummary, "environmentId">>,
): boolean {
  if (canOperateThreads(threads)) return true;
  toastManager.add({
    type: "error",
    title: "Chat action unavailable",
    description: "This connection cannot change one or more selected chats.",
  });
  return false;
}

/**
 * With `embedded` the chat pane hosts the list, so the brand header and workspace switcher stay out.
 * With `column` it is the window's one left column: tabs, projects and chats, on every page.
 */
export default function Sidebar({
  embedded = false,
  column,
  onLeave,
}: {
  readonly embedded?: boolean;
  readonly column?: "window" | "phone";
  /** Closes the phone menu before something else opens. */
  readonly onLeave?: (() => void) | undefined;
} = {}) {
  const allProjects = useProjects();
  const projectOrder = useUiStateStore((store) => store.projectOrder);
  const allThreads = useThreadShells();
  // ADR-0080: the sidebar lists only the active AIOS workspace's projects and threads.
  const aiosWorkspace = useActiveAiosWorkspace();
  const { projects, threads } = useMemo(
    () =>
      scopeToWorkspace({
        environmentId: aiosWorkspace.environmentId,
        workspaces: aiosWorkspace.workspaces,
        active: aiosWorkspace.active,
        projects: allProjects,
        threads: allThreads,
      }),
    [
      aiosWorkspace.environmentId,
      aiosWorkspace.workspaces,
      aiosWorkspace.active,
      allProjects,
      allThreads,
    ],
  );
  const router = useRouter();
  const { isMobile, setOpenMobile } = useSidebar();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const sidebarProjectSortOrder = useClientSettings((s) => s.sidebarProjectSortOrder);
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const workingShelfEnabled = useClientSettings((s) => s.sidebarWorkingShelfEnabled);
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const {
    settleThread,
    unsettleThread,
    snoozeThread,
    unsnoozeThread,
    pinThread,
    unpinThread,
    setThreadAutoSettle,
    reorderPinnedThread,
    reorderActiveThread,
    markThreadUnread,
    archiveThread,
    deleteThread,
  } = useThreadActions();
  const updateThreadMetadata = useOrchestrationCommand(threadEnvironment.updateMetadata, {
    reportFailure: false,
  });
  const { copyToClipboard: copyPathToClipboard } = useCopyToClipboard<{ path: string }>({
    onCopy: ({ path }) => {
      toastManager.add({
        type: "success",
        title: "Path copied",
        description: path,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Could not copy path",
          ...userErrorToastFields(error),
        }),
      );
    },
  });
  const { copyToClipboard: copyBranchToClipboard } = useCopyToClipboard<{ branch: string }>({
    target: "branch name",
    onCopy: ({ branch }) => {
      toastManager.add({
        type: "success",
        title: "Branch copied",
        description: branch,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Could not copy branch",
          ...userErrorToastFields(error),
        }),
      );
    },
  });
  const { copyToClipboard: copyThreadIdToClipboard } = useCopyToClipboard<{ threadId: ThreadId }>({
    onCopy: ({ threadId }) => {
      toastManager.add({
        type: "success",
        title: "Chat ID copied",
        description: threadId,
      });
    },
    onError: (error) => {
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Could not copy chat ID",
          ...userErrorToastFields(error),
        }),
      );
    },
  });
  const newThreadContext = useHandleNewThread();
  const openAddProjectCommandPalette = useCallback(
    () => openCommandPalette({ open: "add-project" }),
    [],
  );
  const environments = useEnvironmentIdentities();
  const serverConfigs = useAtomValue(environmentServerConfigsAtom);
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const clearSelection = useThreadSelectionStore((s) => s.clearSelection);
  const setSelectionAnchor = useThreadSelectionStore((s) => s.setAnchor);
  const toggleThreadSelection = useThreadSelectionStore((s) => s.toggleThread);
  const rangeSelectTo = useThreadSelectionStore((s) => s.rangeSelectTo);
  const acknowledgeWoke = useAcknowledgeThreadWoke();
  const routeTarget = useParams({
    strict: false,
    select: (params) => resolveThreadRouteTarget(params),
  });
  const routeDraftThread = useComposerDraftStore((store) =>
    routeTarget?.kind === "draft" ? store.getDraftSession(routeTarget.draftId) : null,
  );
  const routeThreadRef = useMemo(
    () => resolveActiveThreadRouteRef(routeTarget, routeDraftThread),
    [routeDraftThread, routeTarget],
  );
  const routeThreadKey = routeThreadRef ? scopedThreadKey(routeThreadRef) : null;
  const routeTargetRef = useRef(routeTarget);
  routeTargetRef.current = routeTarget;
  // Post-settle navigation validates against the CURRENT route, not the one
  // captured when the settle started: if the user navigated elsewhere while
  // the command was in flight, completing it must not yank them away.
  const routeThreadKeyRef = useRef(routeThreadKey);
  routeThreadKeyRef.current = routeThreadKey;

  const environmentLabelById = useMemo(
    () =>
      new Map(
        environments.map((environment) => [environment.environmentId, environment.label] as const),
      ),
    [environments],
  );
  const environmentMachineById = useEnvironmentMachines();
  const orderedProjects = useMemo(
    () =>
      orderItemsByPreferredIds({
        items: projects,
        preferredIds: projectOrder,
        getId: getProjectOrderKey,
        getPreferenceIds: (project) => [
          getProjectOrderKey(project),
          legacyProjectCwdPreferenceKey(project.workspaceRoot),
        ],
      }),
    [projectOrder, projects],
  );
  const unsortedProjectGroups = useMemo(
    () =>
      buildSidebarProjectSnapshots({
        projects: sidebarProjectSortOrder === "manual" ? orderedProjects : projects,
        settings: projectGroupingSettings,
        primaryEnvironmentId,
        resolveEnvironmentLabel: (environmentId) => environmentLabelById.get(environmentId) ?? null,
      }),
    [
      environmentLabelById,
      orderedProjects,
      primaryEnvironmentId,
      projectGroupingSettings,
      projects,
      sidebarProjectSortOrder,
    ],
  );
  const projectGroups = useMemo(
    () => sortSidebarV2ProjectGroups(unsortedProjectGroups, threads, sidebarProjectSortOrder),
    [sidebarProjectSortOrder, threads, unsortedProjectGroups],
  );
  const projectGroupsRef = useRef(projectGroups);
  projectGroupsRef.current = projectGroups;
  // Threads on non-primary environments (T3 Connect, hosted) resolve their
  // provider entry from their own environment's config: default instance ids
  // are driver slugs, so a flat map would collide across environments.
  const providerEntriesByEnvironment = useMemo(
    () =>
      deriveProviderEntriesByEnvironment(
        [...serverConfigs].map(
          ([environmentId, config]) => [environmentId, config.providers, config.settings] as const,
        ),
      ),
    [serverConfigs],
  );
  // Rows read the project record for its icon and cwd. Group labels can include
  // a repository owner or a different title, so they travel separately.
  const projectByKey = useMemo(
    () => new Map(projects.map((project) => [`${project.environmentId}:${project.id}`, project])),
    [projects],
  );
  const projectDisplayNameByKey = useMemo(
    () =>
      new Map(
        projectGroups.flatMap((group) =>
          group.memberProjects.map(
            (project) => [`${project.environmentId}:${project.id}`, group.displayName] as const,
          ),
        ),
      ),
    [projectGroups],
  );

  const nowMinute = useNowMinute();
  const changeRequestSnapshotByKey = useAtomValue(threadChangeRequestSnapshotsAtom);
  // Snooze wake times are second-precise, so classifying with the quantized
  // minute would hold a woken thread on the shelf for up to a minute. The
  // wake timer (armed below, after the partition knows the boundary) stores
  // the instant it fired, and memos read time only through sidebarClockNow.
  const [snoozeWakeAt, setSnoozeWakeAt] = useState<string | null>(null);

  // Project scope: one menu above the list. Scoping filters the list without
  // making the header width depend on the number or length of project names.
  // The selection lives in the persisted UI store next to the other sidebar
  // project preferences, so routes that unmount the sidebar (Settings) and
  // app restarts keep it.
  const projectScopeKeys = useUiStateStore((store) => store.sidebarProjectScopeKeys);
  // One string for resets and deps; several keys join so a change compares by value.
  const projectScopeKey = projectScopeKeys.length === 0 ? null : projectScopeKeys.join("\n");
  const sidebarView = useSidebarViewStore((store) => store.view);
  useArchiveMerge();
  // Manual is the only drag order. Every other sort orders rows by time, with
  // group headers or as one flat list.
  const groupedSidebar = !sidebarView.manualOrder;
  // Working stays at the bottom in every view, with a gap above it.
  const workingShelfActive = workingShelfEnabled;
  // Manual order wins over the shelf's time order.
  const activeTimeOrdered = workingShelfActive && !sidebarView.manualOrder;
  const [needsAttentionOnly, setNeedsAttentionOnly] = useLocalStorage(
    NEEDS_ATTENTION_ONLY_KEY,
    false,
    Schema.Boolean,
  );
  const [starredOnly, setStarredOnly] = useLocalStorage(STARRED_ONLY_KEY, false, Schema.Boolean);
  // The column opens on the projects each time. The full chat list is one step away.
  const [listView, setListView] = useState<"projects" | "chats">("projects");
  const [draftsShelfExpanded, setDraftsShelfExpanded] = useLocalStorage(
    DRAFTS_SHELF_EXPANDED_KEY,
    true,
    Schema.Boolean,
  );
  const toggleDraftsShelf = useCallback(() => {
    const heading = document
      .querySelector('[data-testid="sidebar-drafts-shelf-toggle"]')
      ?.closest("li");
    toggleGroupWithMotion({
      key: "sidebar-drafts",
      expanding: !draftsShelfExpanded,
      rows: () =>
        rowsAfter(
          heading,
          (row) => row.querySelector('[data-testid="sidebar-draft-row"]') !== null,
        ),
      // The open draft stays in the closed shelf.
      stays: (row) => row.querySelector('[aria-current="page"]') !== null,
      commit: () => setDraftsShelfExpanded((value) => !value),
    });
  }, [draftsShelfExpanded, setDraftsShelfExpanded]);
  const [collapsedGroupIds, setCollapsedGroupIds] = useLocalStorage(
    COLLAPSED_GROUP_IDS_KEY,
    {},
    Schema.Record(Schema.String, Schema.Boolean),
  );
  const toggleGroupCollapsed = useCallback(
    (groupId: string) => {
      const heading = document
        .querySelector(`[data-testid="sidebar-group-toggle-${CSS.escape(groupId)}"]`)
        ?.closest("li");
      toggleGroupWithMotion({
        key: `sidebar-group:${groupId}`,
        expanding: collapsedGroupIds[groupId] === true,
        rows: () => rowsAfter(heading, (row) => row.hasAttribute("data-thread-item")),
        // The open chat stays in a closed group, so it must not shrink.
        stays: (row) => row.dataset.threadItem === routeThreadKeyRef.current,
        commit: () =>
          setCollapsedGroupIds((current) => ({
            ...current,
            [groupId]: current[groupId] !== true,
          })),
      });
    },
    [collapsedGroupIds, setCollapsedGroupIds],
  );
  const threadSortOrder = useClientSettings((s) => s.sidebarThreadSortOrder);
  const updateClientSettings = useUpdateClientSettings();
  const lastVisitedAtById = useUiStateStore((store) => store.threadLastVisitedAtById);
  const setProjectScopeKeys = useUiStateStore((store) => store.setSidebarProjectScopeKeys);
  const toggleProjectScopeKey = (key: string) =>
    setProjectScopeKeys(
      projectScopeKeys.includes(key)
        ? projectScopeKeys.filter((candidate) => candidate !== key)
        : [...projectScopeKeys, key],
    );
  // {value, label} items let Base UI drive the combobox selection contract
  // while the popup search filters the same collection.
  const projectScopeItems = useMemo(
    () => [
      { value: "all", label: "All projects" },
      ...projectGroups.map((project) => ({
        value: project.projectKey,
        label: project.displayName,
      })),
    ],
    [projectGroups],
  );
  // Same-named projects on two machines are only told apart by where they
  // live, so rows on another machine carry its icon once the catalog spans
  // more than one environment; a single-machine catalog stays as it was.
  const showProjectEnvironments = useMemo(
    () => projectGroupsSpanEnvironments(projectGroups),
    [projectGroups],
  );
  const scratchMachineLabelFor = useCallback(
    (thread: Pick<SidebarThreadSummary, "environmentId" | "projectId">) => {
      if (!showProjectEnvironments) return null;
      const project = projectByKey.get(`${thread.environmentId}:${thread.projectId}`);
      if (
        !project ||
        !isScratchProject(project, serverConfigs.get(thread.environmentId)?.scratchWorkspaceRoot)
      ) {
        return null;
      }
      return environmentLabelById.get(thread.environmentId) ?? null;
    },
    [environmentLabelById, projectByKey, serverConfigs, showProjectEnvironments],
  );
  const projectGroupByScopeKey = useMemo(
    () => new Map(projectGroups.map((project) => [project.projectKey, project] as const)),
    [projectGroups],
  );
  const selectedProjectScopeItem = useMemo(
    () =>
      projectScopeKeys.length > 1
        ? null
        : (projectScopeItems.find((item) => item.value === (projectScopeKeys[0] ?? "all")) ??
          projectScopeItems[0]!),
    [projectScopeItems, projectScopeKeys],
  );
  const [projectScopeMenuState, dispatchProjectScopeMenu] = useReducer(
    reduceSidebarProjectScopeMenuState,
    { open: false, query: "" },
  );
  const projectScopeFilter = useComboboxFilter();
  // Filtering derives from the same React state that controls the input, so
  // the visible query and the visible list can never desync — the peer wiring
  // in DiffPanel and BranchToolbarBranchSelector. "All projects" is the default
  // row, not a searchable entry: it heads the list while the query is empty and
  // drops out while filtering, so it can't outrank a project match under
  // autoHighlight and no-hit queries reach the empty state.
  const filteredProjectScopeItems = useMemo(
    () =>
      filterSidebarProjectScopeItems({
        items: projectScopeItems,
        query: projectScopeMenuState.query,
        matches: (item, query) =>
          projectScopeFilter.contains(item, query, (candidate) => candidate.label),
      }),
    [projectScopeFilter, projectScopeItems, projectScopeMenuState.query],
  );
  const scopedProjectGroups = useMemo(
    () => projectGroups.filter((project) => projectScopeKeys.includes(project.projectKey)),
    [projectGroups, projectScopeKeys],
  );
  const scopedProjectKeys = useMemo(
    () =>
      scopedProjectGroups.length === 0
        ? null
        : new Set(
            scopedProjectGroups.flatMap((project) =>
              project.memberProjectRefs.map(
                (projectRef) => `${projectRef.environmentId}:${projectRef.projectId}`,
              ),
            ),
          ),
    [scopedProjectGroups],
  );
  // A persisted scope key whose project is gone drops out (all projects once
  // none is left), but only after every catalog environment has a live project
  // snapshot. Cached or disconnected environments cannot establish that.
  const allProjectSnapshotsReady = useAllEnvironmentProjectSnapshotsReady();
  useEffect(() => {
    if (!allProjectSnapshotsReady || scopedProjectGroups.length === projectScopeKeys.length) {
      return;
    }
    setProjectScopeKeys(scopedProjectGroups.map((project) => project.projectKey));
  }, [allProjectSnapshotsReady, projectScopeKeys, scopedProjectGroups, setProjectScopeKeys]);
  // Count-only subscription: the parent needs "are there draft rows" for the
  // empty state, while SidebarDraftBlock owns the per-keystroke content
  // subscription. Selecting a number keeps typing in a draft composer from
  // re-rendering the whole sidebar. Approximates the block's row filter
  // (every non-promoted session with content); it can overcount by one for
  // an open never-left draft, which only softens the empty state.
  const routeDraftIdForRows = routeTarget?.kind === "draft" ? routeTarget.draftId : null;
  const visibleDraftSessionCount = useComposerDraftStore((store) => {
    let count = 0;
    for (const [draftKey, session] of Object.entries(store.draftThreadsByThreadKey)) {
      if (session.promotedTo != null) {
        continue;
      }
      if (!composerDraftHasUserContent(store.draftsByThreadKey[draftKey])) {
        continue;
      }
      if (
        scopedProjectKeys !== null &&
        !scopedProjectKeys.has(`${session.environmentId}:${session.projectId}`)
      ) {
        continue;
      }
      count += 1;
    }
    return count;
  });
  // Scope flips drop the selection: rows selected under the old scope may be
  // hidden now, and bulk actions must never count or touch invisible rows.
  useEffect(() => {
    clearSelection();
  }, [clearSelection, projectScopeKey]);

  const projectCommands = useProjectCommands();
  const openProjectSettings = useCallback(
    (projectGroup: SidebarProjectSnapshot) => {
      if (isMobile) {
        setOpenMobile(false);
      }
      void router.navigate({
        to: "/projects/$projectKey",
        params: { projectKey: projectGroup.projectKey },
      });
    },
    [isMobile, router, setOpenMobile],
  );
  // Anchor for the scope popup: the header search field, not its icon trigger.
  const headerSearchRef = useRef<HTMLDivElement | null>(null);
  // Safari can send a click after Ctrl+click opens settings. Ignore that one
  // selection, then clear the guard when the picker opens again.
  const suppressNextScopeChangeRef = useRef(false);
  const highlightedProjectScopeKeyRef = useRef<string | null>(null);
  const handleProjectSettings = useCallback(
    (
      event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLInputElement>,
      projectGroup: SidebarProjectSnapshot,
    ) => {
      event.preventDefault();
      event.stopPropagation();
      suppressNextScopeChangeRef.current = true;
      dispatchProjectScopeMenu({ type: "project-settings-opened" });
      openProjectSettings(projectGroup);
    },
    [openProjectSettings],
  );

  // Keep a dropped row at its destination while its server applies the
  // lifecycle command and any order-key writes. The next pickup waits for
  // this hold so a second drop cannot replace an unconfirmed placement.
  const [optimisticDrop, setOptimisticDrop] = useState<{
    readonly key: string;
    readonly sourceSection: SidebarSection;
    readonly section: "pinned" | "active" | "settled";
    readonly occurredAt: string;
    readonly clearsSnooze: boolean;
    /** Full destination order for pinned and active drops. */
    readonly order: readonly string[] | null;
    /** Destination order keys before the drop, to recognize concurrent writes. */
    readonly keysAtDrop: ReadonlyMap<string, string | null>;
    /** The keys this drop writes (one per planned assignment). The
        override holds until all of them appear in canonical state. */
    readonly assignedKeys: ReadonlyMap<string, string>;
  } | null>(null);
  const {
    pinnedThreads,
    draggableThreadKeys,
    activeReorderableThreadKeys,
    activeThreads,
    workingThreads,
    subagentThreads,
    snoozedThreads,
    settledThreads,
    snoozeNow,
  } = useMemo(() => {
    // Snooze classification uses a REAL clock, not the quantized minute:
    // wake times are second-precise and a woken thread must not linger on
    // the shelf for the rest of the minute. snoozeWakeAt re-runs this
    // memo exactly at the next wake boundary.
    const preciseNow = sidebarClockNow(nowMinute, snoozeWakeAt);
    // Subagent child threads live in the parent's Agents surface, not the
    // sidebar roster (v2 models them as real threads with lineage).
    const baseVisible = filterSidebarV2VisibleThreads(threads, scopedProjectKeys);
    const cacheFiltered =
      sidebarView.cacheFilter === "all"
        ? baseVisible
        : baseVisible.filter(
            (thread) =>
              isSidebarThreadCacheExpired(thread.contextUsage, Date.parse(preciseNow)) ===
              (sidebarView.cacheFilter === "expired"),
          );
    const attentionVisible = needsAttentionOnly
      ? cacheFiltered.filter((thread) => {
          const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
          const lastVisitedAt = resolveThreadLastVisitedAt(
            thread.lastVisitedAt,
            lastVisitedAtById[key],
          );
          return sidebarThreadNeedsAttention(thread, { now: preciseNow, lastVisitedAt });
        })
      : cacheFiltered;
    const visible = starredOnly
      ? attentionVisible.filter((thread) => thread.starredAt != null)
      : attentionVisible;
    inboxReturns.observe(workingShelfEnabled ? threads : null);
    // Helper chats that work, wait or finished unseen get their own shelf.
    const subagents = threads.filter((thread) => {
      if (
        !isSidebarSubagentThread(thread) ||
        thread.settledOverride === "settled" ||
        (scopedProjectKeys !== null &&
          !scopedProjectKeys.has(`${thread.environmentId}:${thread.projectId}`))
      ) {
        return false;
      }
      const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
      return isSidebarSubagentShelfThread(thread, {
        now: preciseNow,
        lastVisitedAt: resolveThreadLastVisitedAt(thread.lastVisitedAt, lastVisitedAtById[key]),
      });
    });
    const pinned: EnvironmentThreadShell[] = [];
    const active: EnvironmentThreadShell[] = [];
    const working: EnvironmentThreadShell[] = [];
    // Working beta: only inbox threads fold away. Pins stay where the user
    // put them, and snoozed or settled threads keep their shelves.
    const inbox = (thread: EnvironmentThreadShell) =>
      workingShelfActive && isSidebarThreadWorking(thread) ? working : active;
    const snoozed: EnvironmentThreadShell[] = [];
    const settled: EnvironmentThreadShell[] = [];
    const draggable = new Set<string>();
    const activeReorderable = new Set<string>();
    for (const thread of visible) {
      const capabilities = serverConfigs.get(thread.environmentId)?.environment.capabilities;
      // Threads on servers without the settlement capability (old server,
      // or descriptor not loaded yet) never classify as settled: the user
      // could neither un-settle nor pin them, so auto-settling them would
      // strand rows in a tail with no working affordances.
      const supportsSettlement = capabilities?.threadSettlement === true;
      const supportsSnooze = capabilities?.threadSnooze === true;
      const threadKey = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
      if (!groupedSidebar && capabilities?.threadActiveReorder === true) {
        activeReorderable.add(threadKey);
      }
      // Older servers retain their existing drag actions. Active placement
      // additionally requires its own ordering capability at the drop target.
      if (
        !groupedSidebar &&
        capabilities?.threadPinning === true &&
        capabilities.threadPinReorder === true
      ) {
        draggable.add(threadKey);
      }
      if (optimisticDrop?.key === threadKey) {
        const projected = applySidebarThreadDrop(
          thread,
          optimisticDrop.section,
          optimisticDrop.occurredAt,
          optimisticDrop.assignedKeys.get(threadKey),
        );
        (optimisticDrop.section === "pinned"
          ? pinned
          : optimisticDrop.section === "settled"
            ? settled
            : inbox(projected)
        ).push(
          optimisticDrop.clearsSnooze
            ? projected
            : { ...projected, snoozedAt: thread.snoozedAt, snoozedUntil: thread.snoozedUntil },
        );
      } else {
        const section = resolveSidebarThreadSection({
          snoozed: supportsSnooze && effectiveSnoozed(thread, { now: preciseNow }),
          settled: supportsSettlement && thread.settledOverride === "settled",
          pinned: thread.pinnedAt != null,
        });
        (section === "snoozed"
          ? snoozed
          : section === "settled"
            ? settled
            : section === "pinned"
              ? pinned
              : inbox(thread)
        ).push(thread);
      }
    }
    // One shared rule on every platform (see sortPinnedThreadsByOrderKey):
    // user-arranged keys first, keyless threads in creation order below.
    // Server capability only gates DRAGGING — it must not influence the
    // sort, or mixed-version fleets would render different pinned orders on
    // web and mobile from the same data.
    const sortedPinned = sortPinnedThreadsForSidebar(pinned);
    // Threads that stall until the user acts lead the inbox, so a newcomer
    // finds what needs them without scanning every row.
    const sortedActive = floatThreadsNeedingUser(
      activeTimeOrdered
        ? sortInboxThreadsByReturn(active, inboxReturns.returnedAt)
        : sortThreadsForSidebar(active),
    );
    return {
      pinnedThreads:
        optimisticDrop?.section !== "pinned" || optimisticDrop.order === null
          ? sortedPinned
          : orderItemsByPreferredIds({
              items: sortedPinned,
              preferredIds: optimisticDrop.order,
              getId: (thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
            }),
      draggableThreadKeys: draggable,
      activeReorderableThreadKeys: activeReorderable,
      activeThreads:
        optimisticDrop?.section !== "active" || optimisticDrop.order === null
          ? sortedActive
          : orderItemsByPreferredIds({
              items: sortedActive,
              preferredIds: optimisticDrop.order,
              getId: (thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
            }),
      // Newest send first; finishing and waking again do not move a row.
      workingThreads: sortWorkingThreadsBySend(working),
      subagentThreads: floatThreadsNeedingUser(subagents),
      // Soonest wake first: "what comes back next" is the shelf's question.
      snoozedThreads: snoozed.toSorted(
        (left, right) =>
          firstValidTimestampMs(left.snoozedUntil ?? null) -
          firstValidTimestampMs(right.snoozedUntil ?? null),
      ),
      settledThreads: sortSettledThreads(settled),
      snoozeNow: preciseNow,
    };
  }, [
    groupedSidebar,
    lastVisitedAtById,
    needsAttentionOnly,
    starredOnly,
    sidebarView.cacheFilter,
    nowMinute,
    optimisticDrop,
    scopedProjectKeys,
    serverConfigs,
    snoozeWakeAt,
    threads,
    activeTimeOrdered,
    workingShelfActive,
    workingShelfEnabled,
  ]);

  const { unreadThreads, unreadCount } = useMemo(() => {
    const now = sidebarClockNow(nowMinute, snoozeWakeAt);
    const visible = filterSidebarV2VisibleThreads(threads, scopedProjectKeys);
    const list: Array<{ thread: EnvironmentThreadShell; wokeAt: string | null }> = [];
    for (const thread of visible) {
      if (thread.settledOverride === "settled") continue;
      const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
      const lastVisitedAt = resolveThreadLastVisitedAt(
        thread.lastVisitedAt,
        lastVisitedAtById[key],
      );
      const { isUnreadOrWoke, wokeAt } = isSidebarThreadUnreadOrWoke(thread, {
        now,
        lastVisitedAt,
      });
      if (isUnreadOrWoke) {
        list.push({ thread, wokeAt });
      }
    }
    return { unreadThreads: list, unreadCount: list.length };
  }, [lastVisitedAtById, nowMinute, scopedProjectKeys, snoozeWakeAt, threads]);

  const handleMarkAllRead = useCallback(() => {
    const nowMs = Date.now();
    for (const { thread, wokeAt } of unreadThreads) {
      const watermarkMs = Math.max(
        nowMs,
        Date.parse(thread.updatedAt || "0") || 0,
        Date.parse(thread.latestRun?.completedAt || "0") || 0,
        wokeAt ? Date.parse(wokeAt) || 0 : 0,
      );
      acknowledgeWoke(
        scopeThreadRef(thread.environmentId, thread.id),
        new Date(watermarkMs + 1).toISOString(),
      );
    }
  }, [acknowledgeWoke, unreadThreads]);

  const threadSearchInputRef = useRef<HTMLInputElement>(null);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [recentSearches, setRecentSearches] = useLocalStorage(
    RECENT_SEARCHES_KEY,
    [] as readonly string[],
    Schema.Array(Schema.String),
  );
  const [activeSearchResultIndex, setActiveSearchResultIndex] = useState(0);
  const isSearchingThreads = threadSearchQuery.trim().length > 0;
  const {
    searchRange,
    setSearchRange,
    searchSort,
    setSearchSort,
    matches: threadSearchMatches,
    totalCount: threadSearchTotalCount,
    isThreadSearchPending,
    threadSearchMatchByKey,
    threadSearchResults,
    searchDateGroupByIndex,
    showMore: showMoreSearchResults,
  } = useSidebarThreadSearch(threads, threadSearchQuery, projectByKey);
  const threadSearchResultOrderKey = threadSearchResults
    .map((thread) => scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)))
    .join("\0");

  useEffect(() => {
    setActiveSearchResultIndex(0);
  }, [threadSearchResultOrderKey]);

  useEffect(() => {
    if (!isSearchingThreads) return;
    document
      .getElementById(`sidebar-thread-search-result-${activeSearchResultIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeSearchResultIndex, isSearchingThreads, threadSearchResultOrderKey]);

  // Arm a timeout for the earliest upcoming wake so the shelf empties the
  // moment a snooze expires instead of on the next minute tick. Sorted
  // soonest-first, so entry 0 is the boundary.
  useEffect(() => {
    const nextWakeAtMs =
      snoozedThreads.length > 0 && snoozedThreads[0]?.snoozedUntil != null
        ? Date.parse(snoozedThreads[0].snoozedUntil)
        : Number.NaN;
    if (Number.isNaN(nextWakeAtMs)) return;
    // setTimeout delays are signed 32-bit: anything larger overflows and
    // fires immediately, turning a far-future wake (event-condition snoozes
    // synced from elsewhere) into a tight re-arm loop. Clamped, the timer
    // just re-arms every ~24.8 days until the wake is in range.
    const delayMs = Math.min(Math.max(0, nextWakeAtMs - Date.now()) + 50, 2_147_483_647);
    const id = window.setTimeout(() => setSnoozeWakeAt(new Date().toISOString()), delayMs);
    return () => window.clearTimeout(id);
  }, [snoozedThreads]);

  // The settled tail renders in pages: history shouldn't dominate the
  // sidebar, and the common lookups are recent. Expansion resets when the
  // filter context changes so a scope/search flip never inherits a deep
  // page state.
  const [settledVisibleCount, setSettledVisibleCount] = useState(SETTLED_TAIL_INITIAL_COUNT);
  const settledResetKey = projectScopeKey ?? "all";
  const lastSettledResetKeyRef = useRef(settledResetKey);
  if (lastSettledResetKeyRef.current !== settledResetKey) {
    lastSettledResetKeyRef.current = settledResetKey;
    setSettledVisibleCount(SETTLED_TAIL_INITIAL_COUNT);
  }
  const visibleSettledThreads = useMemo(() => {
    if (settledThreads.length <= settledVisibleCount) return settledThreads;
    const visible = settledThreads.slice(0, settledVisibleCount);
    // The open thread must never hide under "Show more": navigating into a
    // deep settled thread (search, deep link) pulls its row into the visible
    // tail so the highlight and the un-settle affordance stay reachable.
    if (routeThreadKey !== null) {
      const routeThread = settledThreads
        .slice(settledVisibleCount)
        .find(
          (thread) =>
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
        );
      if (routeThread !== undefined) visible.push(routeThread);
    }
    return visible;
  }, [routeThreadKey, settledThreads, settledVisibleCount]);
  const hiddenSettledCount = settledThreads.length - visibleSettledThreads.length;
  const showMoreSettled = useCallback(
    () => setSettledVisibleCount((count) => count + SETTLED_TAIL_PAGE_COUNT),
    [],
  );
  const [settledShelfExpanded, setSettledShelfExpanded] = useLocalStorage(
    SETTLED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const toggleSettledShelf = useCallback(
    () => setSettledShelfExpanded((value) => !value),
    [setSettledShelfExpanded],
  );
  const renderedSettledThreads = useMemo(() => {
    if (settledShelfExpanded) return visibleSettledThreads;
    if (routeThreadKey === null) return EMPTY_THREADS;
    const routeThread = visibleSettledThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [routeThreadKey, settledShelfExpanded, visibleSettledThreads]);

  // The snoozed shelf is collapsed by default: out of the way, never gone.
  // Collapsed threads don't render (and so don't participate in jump
  // shortcuts or multi-select), matching the settled tail's paging model.
  const [snoozedShelfExpanded, setSnoozedShelfExpanded] = useLocalStorage(
    SNOOZED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const toggleSnoozedShelf = useCallback(
    () => setSnoozedShelfExpanded((value) => !value),
    [setSnoozedShelfExpanded],
  );
  const visibleSnoozedThreads = useMemo(() => {
    if (snoozedShelfExpanded) return snoozedThreads;
    // The open thread must never vanish behind the collapsed shelf: a
    // snoozed thread reached by route (deep link, open before snoozing
    // elsewhere) keeps its row — with highlight and wake affordance — same
    // exception the settled tail's "Show more" makes.
    if (routeThreadKey === null) return EMPTY_THREADS;
    const routeThread = snoozedThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [routeThreadKey, snoozedShelfExpanded, snoozedThreads]);

  // The Subagents shelf is open by default and collapses with the same route exception.
  const [subagentsShelfExpanded, setSubagentsShelfExpanded] = useLocalStorage(
    SUBAGENTS_SHELF_EXPANDED_KEY,
    true,
    Schema.Boolean,
  );
  const toggleSubagentsShelf = useCallback(
    () => setSubagentsShelfExpanded((value) => !value),
    [setSubagentsShelfExpanded],
  );
  const visibleSubagentThreads = useMemo(() => {
    if (subagentsShelfExpanded) return subagentThreads;
    if (routeThreadKey === null) return EMPTY_THREADS;
    const routeThread = subagentThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [routeThreadKey, subagentThreads, subagentsShelfExpanded]);

  // The Working shelf (beta) collapses the same way, with the same route
  // exception: sending a message folds the open thread into the shelf, and
  // its row must stay visible there.
  const [workingShelfExpanded, setWorkingShelfExpanded] = useLocalStorage(
    WORKING_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  const toggleWorkingShelf = useCallback(
    () => setWorkingShelfExpanded((value) => !value),
    [setWorkingShelfExpanded],
  );
  // A chat that newly enters Working folds the shelf shut, so the user never
  // has to collapse it by hand. The first run only records the current set.
  const seenWorkingKeysRef = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const keys = new Set(
      workingThreads.map((thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      ),
    );
    const previous = seenWorkingKeysRef.current;
    seenWorkingKeysRef.current = keys;
    if (previous === null) return;
    for (const key of keys) {
      if (!previous.has(key)) {
        setWorkingShelfExpanded(false);
        return;
      }
    }
  }, [setWorkingShelfExpanded, workingThreads]);
  const visibleWorkingThreads = useMemo(() => {
    if (workingShelfExpanded) return workingThreads;
    if (routeThreadKey === null) return EMPTY_THREADS;
    const routeThread = workingThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [routeThreadKey, workingShelfExpanded, workingThreads]);

  const activeGroups = useMemo(() => {
    if (!groupedSidebar) return [];
    const projectKeyByRef =
      sidebarView.groupBy === "project"
        ? new Map(
            projectGroups.flatMap((project) =>
              project.memberProjectRefs.map(
                (ref) => [`${ref.environmentId}:${ref.projectId}`, project.projectKey] as const,
              ),
            ),
          )
        : null;
    return groupSidebarThreads(activeThreads, {
      groupBy: sidebarView.groupBy,
      now: new Date(sidebarClockNow(nowMinute, snoozeWakeAt)),
      projects: projectGroups.map((project) => ({
        key: project.projectKey,
        label: project.displayName,
      })),
      projectKeyOf: (thread) =>
        projectKeyByRef?.get(`${thread.environmentId}:${thread.projectId}`) ?? null,
      accountKeyOf: (thread) => {
        const instanceId = thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId;
        if (!instanceId || instanceId === "t3code_no_provider") return null;
        return instanceId;
      },
      accountLabelOf: (instanceId) => {
        for (const entries of providerEntriesByEnvironment.values()) {
          const entry = entries.get(instanceId);
          if (entry?.displayName) return entry.displayName;
        }
        return instanceId;
      },
      // Same time the row label shows, so list order and label never disagree.
      timeOf: (thread) =>
        threadSortOrder === "created_at" ? thread.createdAt : threadActivityTimestamp(thread),
      laneOf: (thread) => {
        const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
        const lastVisitedAt = resolveThreadLastVisitedAt(
          thread.lastVisitedAt,
          lastVisitedAtById[key],
        );
        const wokeAtIso = threadWokeAt(thread, { now: snoozeNow });
        const wokeAt = wokeAtIso === null ? null : parseTimestampDate(wokeAtIso);
        const visited = lastVisitedAt === undefined ? null : parseTimestampDate(lastVisitedAt);
        return sidebarStatusLane({
          status: resolveSidebarThreadStatus(thread),
          isUnread: hasUnseenCompletion({ ...thread, lastVisitedAt }),
          isWoke: wokeAt !== null && (visited === null || visited < wokeAt),
        });
      },
    });
  }, [
    activeThreads,
    groupedSidebar,
    lastVisitedAtById,
    nowMinute,
    projectGroups,
    providerEntriesByEnvironment,
    sidebarView.groupBy,
    snoozeNow,
    snoozeWakeAt,
    threadSortOrder,
  ]);
  const visiblePinnedThreads = useMemo(() => {
    if (collapsedGroupIds["pinned"] !== true) return pinnedThreads;
    if (routeThreadKey === null) return EMPTY_THREADS;
    const routeThread = pinnedThreads.find(
      (thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
    );
    return routeThread === undefined ? EMPTY_THREADS : [routeThread];
  }, [collapsedGroupIds, pinnedThreads, routeThreadKey]);

  const visibleActiveThreads = useMemo(() => {
    if (!groupedSidebar) return activeThreads;
    const rows: EnvironmentThreadShell[] = [];
    for (const group of activeGroups) {
      if (collapsedGroupIds[group.id] !== true) {
        rows.push(...group.items);
      } else if (routeThreadKey !== null) {
        const routeThread = group.items.find(
          (thread) =>
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) === routeThreadKey,
        );
        if (routeThread !== undefined) rows.push(routeThread);
      }
    }
    return rows;
  }, [activeGroups, activeThreads, collapsedGroupIds, groupedSidebar, routeThreadKey]);

  const anySectionExpanded =
    (visibleDraftSessionCount > 0 && draftsShelfExpanded) ||
    (pinnedThreads.length > 0 && collapsedGroupIds["pinned"] !== true) ||
    (groupedSidebar && activeGroups.some((group) => collapsedGroupIds[group.id] !== true)) ||
    (workingThreads.length > 0 && workingShelfExpanded) ||
    (subagentThreads.length > 0 && subagentsShelfExpanded) ||
    (snoozedThreads.length > 0 && snoozedShelfExpanded) ||
    (settledThreads.length > 0 && settledShelfExpanded);

  const handleToggleCollapseAllSections = useCallback(() => {
    if (anySectionExpanded) {
      if (visibleDraftSessionCount > 0) setDraftsShelfExpanded(false);
      if (workingThreads.length > 0) setWorkingShelfExpanded(false);
      if (subagentThreads.length > 0) setSubagentsShelfExpanded(false);
      if (snoozedThreads.length > 0) setSnoozedShelfExpanded(false);
      if (settledThreads.length > 0) setSettledShelfExpanded(false);
      setCollapsedGroupIds((current) => {
        const next = { ...current };
        if (pinnedThreads.length > 0) next["pinned"] = true;
        for (const group of activeGroups) {
          next[group.id] = true;
        }
        return next;
      });
    } else {
      setDraftsShelfExpanded(true);
      if (workingThreads.length > 0) setWorkingShelfExpanded(true);
      if (subagentThreads.length > 0) setSubagentsShelfExpanded(true);
      if (snoozedThreads.length > 0) setSnoozedShelfExpanded(true);
      if (settledThreads.length > 0) setSettledShelfExpanded(true);
      setCollapsedGroupIds({});
    }
  }, [
    activeGroups,
    anySectionExpanded,
    pinnedThreads.length,
    setCollapsedGroupIds,
    setDraftsShelfExpanded,
    setSettledShelfExpanded,
    setSnoozedShelfExpanded,
    setSubagentsShelfExpanded,
    setWorkingShelfExpanded,
    settledThreads.length,
    snoozedThreads.length,
    subagentThreads.length,
    visibleDraftSessionCount,
    workingThreads.length,
  ]);

  const orderedThreads = useMemo(
    () => [
      ...visiblePinnedThreads,
      ...visibleActiveThreads,
      ...visibleWorkingThreads,
      ...visibleSubagentThreads,
      ...visibleSnoozedThreads,
      ...renderedSettledThreads,
    ],
    [
      visiblePinnedThreads,
      visibleActiveThreads,
      visibleWorkingThreads,
      visibleSubagentThreads,
      visibleSnoozedThreads,
      renderedSettledThreads,
    ],
  );
  const orderedThreadKeys = useMemo(
    () =>
      orderedThreads.map((thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      ),
    [orderedThreads],
  );
  // Rows call back into the click handler without carrying the ordered list as
  // a prop — a fresh array identity per shell update would defeat every row's
  // memoization. The ref keeps shift-range-select working against the list as
  // rendered at click time.
  const orderedThreadKeysRef = useRef(orderedThreadKeys);
  orderedThreadKeysRef.current = orderedThreadKeys;
  const threadByKey = useMemo(
    () =>
      new Map(
        orderedThreads.map(
          (thread) =>
            [scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), thread] as const,
        ),
      ),
    [orderedThreads],
  );
  // Handlers read these through refs: depending on per-update Map/Set
  // identities would give every row a fresh callback prop on each shell
  // event and defeat row memoization during streaming.
  const threadByKeyRef = useRef(threadByKey);
  threadByKeyRef.current = threadByKey;
  // handleNewThread is inherently unstable (depends on the projects list);
  // a ref keeps it out of attemptSettle's dependency array.
  const handleNewThreadRef = useRef(newThreadContext.handleNewThread);
  handleNewThreadRef.current = newThreadContext.handleNewThread;
  const settledThreadKeys = useMemo(
    () =>
      new Set(
        settledThreads.map((thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        ),
      ),
    [settledThreads],
  );
  const settledThreadKeysRef = useRef(settledThreadKeys);
  settledThreadKeysRef.current = settledThreadKeys;
  const snoozedThreadKeys = useMemo(
    () =>
      new Set(
        snoozedThreads.map((thread) =>
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        ),
      ),
    [snoozedThreads],
  );
  const snoozedThreadKeysRef = useRef(snoozedThreadKeys);
  snoozedThreadKeysRef.current = snoozedThreadKeys;

  const jumpLabelByKey = useMemo(() => {
    const mapping = new Map<string, string>();
    for (const [index, threadKey] of orderedThreadKeys.entries()) {
      const jumpCommand = threadJumpCommandForIndex(index);
      if (!jumpCommand) break;
      const label = shortcutLabelForCommand(keybindings, jumpCommand);
      if (label) mapping.set(threadKey, label);
    }
    return mapping;
  }, [keybindings, orderedThreadKeys]);
  const { showThreadJumpHints: showJumpHints, updateThreadJumpHintsVisibility } =
    useThreadJumpHintVisibility();

  // Settled threads are live shells, so opening one is plain navigation:
  // history stays readable without un-settling, and sending a message or
  // starting a session un-settles server-side.
  const navigateToThread = useCallback(
    (threadRef: ScopedThreadRef) => {
      if (useThreadSelectionStore.getState().selectedThreadKeys.size > 0) {
        clearSelection();
      }
      const threadKey = scopedThreadKey(threadRef);
      setSelectionAnchor(threadKey);
      if (isMobile) {
        setOpenMobile(false);
      }
      // Paint the picked row first: the chat render after it takes about 100 ms.
      setPendingThreadNavigation(threadKey);
      return afterNextPaint()
        .then(() =>
          router.navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(threadRef),
          }),
        )
        .finally(() => {
          if (pendingThreadNavigation() === threadKey) setPendingThreadNavigation(null);
        });
    },
    [clearSelection, isMobile, router, setOpenMobile, setSelectionAnchor],
  );

  const queuePendingFileDrop = useSidebarPendingFileDropStore((s) => s.queuePendingFileDrop);
  const clearPendingFileDrop = useSidebarPendingFileDropStore((s) => s.clearPendingFileDrop);
  const handleThreadFileDrop = useCallback(
    async (threadRef: ScopedThreadRef, files: File[]) => {
      const dropId = queuePendingFileDrop({ threadRef, files });
      const landedBefore =
        router.buildLocation({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(threadRef),
        }).pathname === router.state.location.pathname;
      if (landedBefore) return;

      try {
        await navigateToThread(threadRef);
        const landed =
          router.buildLocation({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(threadRef),
          }).pathname === router.state.location.pathname;
        if (!landed) clearPendingFileDrop(dropId);
      } catch {
        clearPendingFileDrop(dropId);
      }
    },
    [clearPendingFileDrop, navigateToThread, queuePendingFileDrop, router],
  );

  const navigateToDraft = useCallback(
    (draftId: DraftId) => {
      // Unconditional: also drops a stale selection anchor left by
      // plain-click navigation, so a later shift-click starts fresh
      // instead of ranging from a row that is no longer the context.
      // (clearSelection no-ops when there is nothing to clear.)
      clearSelection();
      if (isMobile) {
        setOpenMobile(false);
      }
      void router.navigate({ to: "/draft/$draftId", params: { draftId } });
    },
    [clearSelection, isMobile, router, setOpenMobile],
  );

  const clearThreadSearch = useCallback(() => {
    setThreadSearchQuery("");
    setActiveSearchResultIndex(0);
  }, []);
  const selectThreadSearchResult = useCallback(
    (thread: EnvironmentThreadShell) => {
      setRecentSearches((recent) => addRecentSearch(recent, threadSearchQuery));
      const threadRef = scopeThreadRef(thread.environmentId, thread.id);
      const match = threadSearchMatchByKey.get(
        threadSearchMatchKey({ environmentId: thread.environmentId, threadId: thread.id }),
      );
      // A snippet click already queued its own message; a row click lands on the newest match.
      if (match)
        queueThreadFind(scopedThreadKey(threadRef), threadSearchQuery, match.messageId, true);
      // Keep the query and results so the user can go back to another hit.
      navigateToThread(threadRef);
    },
    [navigateToThread, setRecentSearches, threadSearchMatchByKey, threadSearchQuery],
  );
  const handleThreadSearchKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      // IME composition (Japanese/Chinese input) uses the same keys; committing
      // a candidate must not move the highlight or navigate away mid-compose.
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape" && isSearchingThreads) {
        event.preventDefault();
        event.stopPropagation();
        clearThreadSearch();
        return;
      }
      if (threadSearchResults.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveSearchResultIndex((index) => (index + 1) % threadSearchResults.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveSearchResultIndex(
          (index) => (index - 1 + threadSearchResults.length) % threadSearchResults.length,
        );
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const result = threadSearchResults[activeSearchResultIndex];
        if (result) selectThreadSearchResult(result);
      }
    },
    [
      activeSearchResultIndex,
      clearThreadSearch,
      isSearchingThreads,
      selectThreadSearchResult,
      threadSearchResults,
    ],
  );

  const [renamingThreadKey, setRenamingThreadKey] = useState<string | null>(null);
  const [renamingTitle, setRenamingTitle] = useState("");
  const startThreadRename = useCallback((threadRef: ScopedThreadRef, title: string) => {
    if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
    setRenamingThreadKey(scopedThreadKey(threadRef));
    setRenamingTitle(title);
  }, []);
  const cancelThreadRename = useCallback(() => setRenamingThreadKey(null), []);
  const commitThreadRename = useCallback(
    (threadRef: ScopedThreadRef, title: string, originalTitle: string) => {
      void (async () => {
        if (!readEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope)) return;
        const trimmed = title.trim();
        setRenamingThreadKey(null);
        if (trimmed.length === 0) {
          toastManager.add({ type: "warning", title: "Chat title cannot be empty" });
          return;
        }
        if (trimmed === originalTitle) return;
        const result = await updateThreadMetadata({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, title: trimmed },
        });
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not rename chat",
              ...userErrorToastFields(error),
            }),
          );
        }
      })();
    },
    [updateThreadMetadata],
  );

  const handleThreadClick = useCallback(
    (event: ReactMouseEvent, threadRef: ScopedThreadRef) => {
      if (isSidebarNestedLinkClick(event.target)) return;
      const isMac = isMacPlatform(navigator.platform);
      const isModClick = isMac ? event.metaKey : event.ctrlKey;
      const threadKey = scopedThreadKey(threadRef);
      if (isModClick) {
        event.preventDefault();
        toggleThreadSelection(threadKey);
        return;
      }
      if (event.shiftKey) {
        event.preventDefault();
        rangeSelectTo(threadKey, orderedThreadKeysRef.current);
        return;
      }
      if (isTrailingDoubleClick(event.detail)) {
        return;
      }
      navigateToThread(threadRef);
    },
    [navigateToThread, rangeSelectTo, toggleThreadSelection],
  );

  // A settle per thread at a time: double clicks and repeated menu picks
  // must not dispatch a second settle that fails and toasts a false error.
  const settlingThreadKeysRef = useRef(new Set<string>());
  // Parking the thread you're looking at (settle or snooze) moves you
  // forward: the next remaining card (never a settled or snoozed row, never
  // one leaving in the same batch), or a fresh draft in this project when it
  // was the last active one. Callers snapshot the plan BEFORE the command
  // mutates the partition; background parks never navigate (null plan).
  const planForwardNavigation = useCallback(
    (threadKey: string, coParkingKeys?: ReadonlySet<string>): (() => void) | null => {
      if (routeThreadKeyRef.current !== threadKey) return null;
      const shell = threadByKeyRef.current.get(threadKey);
      const orderedKeys = orderedThreadKeysRef.current;
      const settledKeys = settledThreadKeysRef.current;
      const snoozedKeys = snoozedThreadKeysRef.current;
      const currentIndex = orderedKeys.indexOf(threadKey);
      const nextCardKey =
        currentIndex === -1
          ? null
          : ([...orderedKeys.slice(currentIndex + 1), ...orderedKeys.slice(0, currentIndex)].find(
              (key) => !settledKeys.has(key) && !snoozedKeys.has(key) && !coParkingKeys?.has(key),
            ) ?? null);
      const nextThread = nextCardKey ? threadByKeyRef.current.get(nextCardKey) : null;
      return nextThread
        ? () => navigateToThread(scopeThreadRef(nextThread.environmentId, nextThread.id))
        : shell
          ? () =>
              void handleNewThreadRef.current(scopeProjectRef(shell.environmentId, shell.projectId))
          : () => void router.navigate({ to: "/" });
    },
    [navigateToThread, router],
  );

  const attemptSettle = useCallback(
    (threadRef: ScopedThreadRef, opts: { coSettlingKeys?: ReadonlySet<string> } = {}) => {
      const threadKey = scopedThreadKey(threadRef);
      if (settlingThreadKeysRef.current.has(threadKey)) return;
      const navigateAfterSettle = planForwardNavigation(threadKey, opts.coSettlingKeys);
      settlingThreadKeysRef.current.add(threadKey);
      // A promise chain, not try/finally: the React Compiler and its lint rules cannot read
      // dependencies used inside try/finally.
      void settleThread(threadRef, { skipRetroAsk: (opts.coSettlingKeys?.size ?? 0) > 1 })
        .then((result) => {
          if (result._tag === "Failure") {
            // Never navigate away from a thread that did not settle.
            if (!isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Could not mark the chat as done",
                  ...userErrorToastFields(error),
                }),
              );
            }
            return;
          }
          // Only move forward if the user is still on the settled thread —
          // a navigation made during the await wins over ours.
          if (
            shouldNavigateAfterThreadPark({
              threadKey,
              currentThreadKey: routeThreadKeyRef.current,
              action: "settle",
              now: new Date().toISOString(),
              thread: readThreadShell(threadRef),
            })
          ) {
            navigateAfterSettle?.();
          }
        })
        .finally(() => {
          settlingThreadKeysRef.current.delete(threadKey);
        });
    },
    [planForwardNavigation, settleThread],
  );
  // Post-settle navigation must skip threads settling in this same batch —
  // they are all leaving the card block together. Rows that are already
  // explicitly settled are skipped: nothing to do on a valid mixed selection.
  // Pinned rows ARE included: the decider clears the pin as part of settling,
  // so they park like the rest.
  const settleThreads = useCallback(
    (threadKeys: readonly string[]) => {
      const coSettlingKeys = new Set(threadKeys);
      for (const threadKey of threadKeys) {
        const thread = threadByKeyRef.current.get(threadKey);
        if (!thread || thread.settledOverride === "settled") continue;
        attemptSettle(scopeThreadRef(thread.environmentId, thread.id), { coSettlingKeys });
      }
    },
    [attemptSettle],
  );
  const attemptUnsettle = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unsettleThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not mark the chat as not done",
              ...userErrorToastFields(error),
            }),
          );
        }
      })();
    },
    [unsettleThread],
  );
  const attemptUnsnooze = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unsnoozeThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not bring the chat back",
              ...userErrorToastFields(error),
            }),
          );
        }
      })();
    },
    [unsnoozeThread],
  );
  const threadListRef = useRef<HTMLUListElement | null>(null);
  const dragLabelOffsetRef = useRef(0);
  const restrictBelowPins = useCallback<Modifier>(
    (args) => restrictBelowSidebarLabel(args, dragLabelOffsetRef.current),
    [],
  );
  const listMotionRef = useRef<ReturnType<typeof createSidebarListMotion> | null>(null);
  const attachListMotionRef = useCallback((node: HTMLUListElement | null) => {
    threadListRef.current = node;
    listMotionRef.current?.dispose();
    listMotionRef.current = node === null ? null : createSidebarListMotion(node);
    listMotionRef.current?.update(false);
  }, []);

  // Hold the chosen section and order until every key write arrives. This
  // also covers first-time ordering, which assigns keys to keyless neighbors.
  // A failed write, concurrent reorder, or membership change releases the hold.
  const [dragState, setDragState] = useState<{
    readonly activeKey: string;
    readonly activeSection: SidebarSection;
    readonly occurredAt: string;
    readonly activationY: number | null;
    readonly targetSection: SidebarSection | null;
    readonly contextDrag: boolean;
  } | null>(null);
  const isContextDrag = dragState?.contextDrag === true;
  const dragTargetSection = isContextDrag ? null : (dragState?.targetSection ?? null);
  const dragSensorRef = useRef<SidebarPointerSensor | null>(null);
  const contextDragKeyRef = useRef<string | null>(null);
  const finishThreadDrag = useCallback((started: boolean) => {
    dragSensorRef.current = null;
    contextDragKeyRef.current = null;
    endThreadContextDrag();
    if (started) {
      listMotionRef.current?.release();
      setDragState(null);
    }
  }, []);
  const attachDragSensor = useCallback((sensor: SidebarPointerSensor) => {
    dragSensorRef.current = sensor;
  }, []);
  const cancelThreadDrag = useCallback(() => {
    dragSensorRef.current?.cancel();
  }, []);
  // Dragged threads: the multi-selection when the picked-up row is part of it.
  const contextDragThreads = useCallback((): ReadonlyArray<ScopedThreadRef> => {
    const key = contextDragKeyRef.current;
    if (key === null) return [];
    const selected = useThreadSelectionStore.getState().selectedThreadKeys;
    const keys = selected.has(key) ? [...selected] : [key];
    return keys.flatMap((candidate) => {
      const ref = parseScopedThreadKey(candidate);
      return ref ? [ref] : [];
    });
  }, []);
  const pointerOutsideThreadList = useCallback((point: { x: number; y: number }) => {
    const bounds = threadListRef.current?.getBoundingClientRect();
    return bounds !== undefined && (point.x < bounds.left || point.x > bounds.right);
  }, []);
  const moveThreadContextDrag = useCallback(
    (point: { x: number; y: number }) => {
      const contextDrag = pointerOutsideThreadList(point);
      setDragState((current) =>
        current === null || current.contextDrag === contextDrag
          ? current
          : { ...current, contextDrag },
      );
      if (!contextDrag) {
        endThreadContextDrag();
        return false;
      }
      const threads = contextDragThreads();
      const title =
        threadByKeyRef.current.get(contextDragKeyRef.current ?? "")?.title.trim() || "Chat";
      moveThreadContextDragGhost(point, { title, count: threads.length });
      return true;
    },
    [contextDragThreads, pointerOutsideThreadList],
  );
  const dropThreadContextDrag = useCallback(
    (point: { x: number; y: number }) => {
      if (!pointerOutsideThreadList(point)) return false;
      dropThreadContext(point, contextDragThreads());
      // Releasing outside the list never reorders, whether or not a composer took the drop.
      return true;
    },
    [contextDragThreads, pointerOutsideThreadList],
  );
  const dndSensors = useSensors(
    useSensor(SidebarPointerSensor, {
      distance: SIDEBAR_DRAG_DISTANCE,
      onAttach: attachDragSensor,
      onFinish: finishThreadDrag,
      onMove: moveThreadContextDrag,
      onDrop: dropThreadContextDrag,
    }),
  );
  const sectionByThreadKey = useMemo(() => {
    const map = new Map<string, SidebarSection>();
    const add = (list: readonly EnvironmentThreadShell[], section: SidebarSection) => {
      for (const thread of list) {
        map.set(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)), section);
      }
    };
    add(pinnedThreads, "pinned");
    add(activeThreads, "active");
    add(workingThreads, "working");
    add(subagentThreads, "subagents");
    add(snoozedThreads, "snoozed");
    add(settledThreads, "settled");
    return map;
  }, [
    activeThreads,
    pinnedThreads,
    settledThreads,
    snoozedThreads,
    subagentThreads,
    workingThreads,
  ]);
  const sectionByThreadKeyRef = useRef(sectionByThreadKey);
  sectionByThreadKeyRef.current = sectionByThreadKey;
  // Drag a row action to apply it to the armed rows in the same section.
  // Staying in one section keeps an overshoot from changing neighboring
  // sections, whose boundaries may be hidden outside a row drag. The sweep
  // runs on the row drag's sensor and ref, so unmounting the list cancels it.
  const [actionSweep, setActionSweep] = useState<{
    action: SidebarSweepAction;
    keys: ReadonlySet<string>;
  } | null>(null);
  const startActionSweep = useCallback(
    (threadRef: ScopedThreadRef, action: SidebarSweepAction, event: PointerEvent) => {
      const originKey = scopedThreadKey(threadRef);
      const originSection = sectionByThreadKeyRef.current.get(originKey);
      const canApply = (key: string) => {
        const thread = threadByKeyRef.current.get(key);
        const capabilities =
          thread && serverConfigs.get(thread.environmentId)?.environment.capabilities;
        return (
          thread !== undefined &&
          sectionByThreadKeyRef.current.get(key) === originSection &&
          (action === "unsnooze"
            ? capabilities?.threadSnooze === true
            : capabilities?.threadSettlement === true)
        );
      };
      let targetKey: string | null = null;
      let sweptKeys: string[] = [];
      const sweepTo = (key: string | null) => {
        if (key === null || key === targetKey) return;
        targetKey = key;
        sweptKeys = resolveSidebarSweepKeys(orderedThreadKeysRef.current, originKey, key, canApply);
        setActionSweep({ action, keys: new Set(sweptKeys) });
      };
      dragSensorRef.current = new SidebarPointerSensor({
        active: originKey,
        event,
        options: {
          distance: SIDEBAR_DRAG_DISTANCE,
          onAttach: () => {},
          onFinish: () => {
            dragSensorRef.current = null;
            setActionSweep(null);
          },
        },
        onPending: () => {},
        onStart: () => sweepTo(originKey),
        onMove: ({ y }) =>
          sweepTo(threadListRef.current && sidebarThreadKeyAtY(threadListRef.current, y)),
        // Also runs after a press that never moved. Nothing is swept then,
        // and the button's own click applies its action. Rows that changed
        // section mid-gesture, say pinned from another device, are skipped.
        onEnd: () => {
          const keys = sweptKeys.filter(canApply);
          if (action === "settle") {
            settleThreads(keys);
            return;
          }
          for (const key of keys) {
            const ref = parseScopedThreadKey(key);
            if (ref === null) continue;
            if (action === "unsettle") attemptUnsettle(ref);
            else attemptUnsnooze(ref);
          }
        },
        onCancel: () => {},
        onAbort: () => {},
      });
    },
    [attemptUnsettle, attemptUnsnooze, serverConfigs, settleThreads],
  );
  const pinnedKeys = useMemo(
    () =>
      pinnedThreads.map((thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      ),
    [pinnedThreads],
  );
  const activeKeys = useMemo(
    () =>
      activeThreads.map((thread) =>
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
      ),
    [activeThreads],
  );
  useEffect(() => {
    if (optimisticDrop === null) return;
    const canonicalByKey = new Map(
      threads.map((thread) => [
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        thread,
      ]),
    );
    const thread = canonicalByKey.get(optimisticDrop.key);
    if (thread === undefined || thread.archivedAt !== null) {
      setOptimisticDrop(null);
      return;
    }
    const canonicalSection = effectiveSnoozed(thread, { now: new Date().toISOString() })
      ? "snoozed"
      : thread.settledOverride === "settled"
        ? "settled"
        : thread.pinnedAt != null
          ? "pinned"
          : "active";
    if (
      canonicalSection !== optimisticDrop.sourceSection &&
      canonicalSection !== optimisticDrop.section
    ) {
      setOptimisticDrop(null);
      return;
    }
    if (optimisticDrop.order === null) {
      // Settle also emits unpin/unsnooze events. Wait for the entire move
      // before releasing the projected fields and sort timestamps.
      if (
        canonicalSection === optimisticDrop.section &&
        thread.pinnedAt == null &&
        (!optimisticDrop.clearsSnooze || thread.snoozedUntil == null)
      ) {
        setOptimisticDrop(null);
      }
      return;
    }
    if (canonicalSection !== optimisticDrop.section) return;
    if (optimisticDrop.clearsSnooze && thread.snoozedUntil != null) return;
    const destinationKeys = optimisticDrop.section === "pinned" ? pinnedKeys : activeKeys;
    const canonicalDestination = destinationKeys.flatMap((key) => {
      const canonical = canonicalByKey.get(key);
      return canonical === undefined ? [] : [canonical];
    });
    const keyByThread = new Map(
      canonicalDestination.map((thread) => [
        scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
        (optimisticDrop.section === "pinned" ? thread.pinOrderKey : thread.activeOrderKey) ?? null,
      ]),
    );
    const heldOrder = optimisticDrop.order;
    const heldKeys = new Set(heldOrder);
    const membershipChanged =
      destinationKeys.length !== heldOrder.length ||
      destinationKeys.some((key) => !heldKeys.has(key));
    const foreignKeyLanded = destinationKeys.some((threadKey) => {
      const currentKey = keyByThread.get(threadKey) ?? null;
      if (currentKey === (optimisticDrop.keysAtDrop.get(threadKey) ?? null)) return false;
      return currentKey !== optimisticDrop.assignedKeys.get(threadKey);
    });
    const allAssignmentsLanded = [...optimisticDrop.assignedKeys].every(
      ([threadKey, orderKey]) => keyByThread.get(threadKey) === orderKey,
    );
    if (membershipChanged || foreignKeyLanded || allAssignmentsLanded) {
      setOptimisticDrop(null);
    }
  }, [activeKeys, optimisticDrop, pinnedKeys, threads]);
  const attemptPin = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        // Fresh pins take the top of the arranged run: pinThread computes a
        // key before the smallest key across ALL pinned shells — including
        // snoozed pins hidden from this list, whose keys are still part of
        // the run — so the new pin can't land beneath a hidden head.
        const result = await pinThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not pin chat",
              ...userErrorToastFields(error),
            }),
          );
        }
      })();
    },
    [pinThread],
  );
  const attemptUnpin = useCallback(
    (threadRef: ScopedThreadRef) => {
      void (async () => {
        const result = await unpinThread(threadRef);
        if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not unpin chat",
              ...userErrorToastFields(error),
            }),
          );
        }
      })();
    },
    [unpinThread],
  );

  const handleThreadDragStart = useCallback(
    (event: DragStartEvent) => {
      const activeKey = String(event.active.id);
      contextDragKeyRef.current = activeKey;
      const activeSection = sectionByThreadKey.get(activeKey);
      if (activeSection === undefined) return;
      // Stop normal section motion before dnd-kit measures the picked-up row.
      listMotionRef.current?.suspend();
      const list = threadListRef.current;
      const pinnedGroup = list
        ?.querySelector<HTMLElement>('[data-testid="sidebar-group-toggle-pinned"]')
        ?.closest("li");
      const header = list?.querySelector<HTMLElement>('[data-testid="sidebar-pinned-header"]');
      if (list && pinnedGroup) {
        const listRect = list.getBoundingClientRect();
        dragLabelOffsetRef.current = pinnedGroup.getBoundingClientRect().bottom - listRect.top + 1;
      } else if (list && header) {
        const listRect = list.getBoundingClientRect();
        const scale = list.offsetWidth > 0 ? listRect.width / list.offsetWidth : 1;
        dragLabelOffsetRef.current =
          header.getBoundingClientRect().top - listRect.top + SIDEBAR_DRAG_LABEL_HEIGHT * scale;
      } else {
        dragLabelOffsetRef.current = 0;
      }
      setDragState({
        activeKey,
        activeSection,
        targetSection: activeSection,
        contextDrag: false,
        occurredAt: new Date().toISOString(),
        activationY:
          event.activatorEvent instanceof PointerEvent ? event.activatorEvent.clientY : null,
      });
    },
    [sectionByThreadKey],
  );
  // Include every visible row in the measured order. Older servers disable
  // pickup on their rows without changing where those rows render.
  const sidebarListItems = useMemo((): readonly SidebarListItem[] => {
    const rowsOf = (
      list: readonly EnvironmentThreadShell[],
      section: SidebarSection,
    ): SidebarListItem[] =>
      list.map((thread) => {
        const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
        return { kind: "thread", key, section };
      });
    const hiddenStatus = (groupId: string, list: readonly EnvironmentThreadShell[]) =>
      collapsedGroupIds[groupId] !== true
        ? null
        : resolveSidebarHeadingStatus(list, {
            now: sidebarClockNow(nowMinute, snoozeWakeAt),
            lastVisitedAt: (index) => {
              const thread = list[index]!;
              const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
              return resolveThreadLastVisitedAt(thread.lastVisitedAt, lastVisitedAtById[key]);
            },
          });
    if (
      pinnedThreads.length +
        activeThreads.length +
        workingThreads.length +
        subagentThreads.length +
        snoozedThreads.length +
        settledThreads.length ===
      0
    ) {
      return [];
    }
    const items: SidebarListItem[] = [{ kind: "marker", marker: "pinned-header" }];
    if (pinnedThreads.length > 0) {
      items.push({
        kind: "group",
        id: "pinned",
        label: "Pinned",
        count: pinnedThreads.length,
        status: hiddenStatus("pinned", pinnedThreads),
      });
      items.push(...rowsOf(visiblePinnedThreads, "pinned"));
    }
    items.push({ kind: "marker", marker: "pinned-divider" });
    items.push({ kind: "marker", marker: "active-placeholder" });
    if (groupedSidebar) {
      for (const group of activeGroups) {
        // The flat list (Group by None) has no heading and cannot collapse.
        if (group.label !== null) {
          items.push({
            kind: "group",
            id: group.id,
            label: group.label,
            count: group.items.length,
            status: hiddenStatus(group.id, group.items),
          });
        }
        const isGroupExpanded = group.label === null || collapsedGroupIds[group.id] !== true;
        const visibleGroupItems = isGroupExpanded
          ? group.items
          : routeThreadKey === null
            ? EMPTY_THREADS
            : group.items.filter(
                (thread) =>
                  scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)) ===
                  routeThreadKey,
              );
        items.push(...rowsOf(visibleGroupItems, "active"));
      }
    } else {
      items.push(...rowsOf(activeThreads, "active"));
    }
    if (workingThreads.length > 0) {
      items.push({ kind: "marker", marker: "working-header" });
      items.push(...rowsOf(visibleWorkingThreads, "working"));
    }
    if (subagentThreads.length > 0) {
      items.push({ kind: "marker", marker: "subagents-header" });
      items.push(...rowsOf(visibleSubagentThreads, "subagents"));
    }
    if (snoozedThreads.length > 0) {
      items.push({ kind: "marker", marker: "snoozed-header" });
      items.push(...rowsOf(visibleSnoozedThreads, "snoozed"));
    }
    items.push({ kind: "marker", marker: "settled-header" });
    const settledRows = rowsOf(renderedSettledThreads, "settled");
    items.push({ kind: "marker", marker: "settled-placeholder" });
    items.push(...settledRows);
    return items;
  }, [
    activeGroups,
    activeThreads,
    collapsedGroupIds,
    groupedSidebar,
    lastVisitedAtById,
    nowMinute,
    pinnedThreads,
    renderedSettledThreads,
    routeThreadKey,
    settledThreads.length,
    snoozeWakeAt,
    snoozedThreads.length,
    subagentThreads.length,
    visiblePinnedThreads,
    visibleSnoozedThreads,
    visibleSubagentThreads,
    visibleWorkingThreads,
    workingThreads.length,
  ]);
  useEffect(() => {
    if (
      dragState !== null &&
      !sidebarListItems.some((item) => item.kind === "thread" && item.key === dragState.activeKey)
    ) {
      cancelThreadDrag();
    }
  }, [cancelThreadDrag, dragState, sidebarListItems]);
  const listMotionPaused = dragState !== null;
  // Every shell event rebuilds sidebarListItems, but rows only move when the
  // rendered order or a row's section changes. Keying the motion pass on that
  // keeps ordinary updates from forcing a layout read and animating rows
  // whose position drifted for other reasons.
  const sidebarListOrderKey = useMemo(
    () =>
      sidebarListItems
        .map((item) =>
          item.kind === "thread"
            ? `${item.key}:${item.section}`
            : item.kind === "group"
              ? `group:${item.id}`
              : item.marker,
        )
        .join("\0"),
    [sidebarListItems],
  );
  const sidebarListHasRows = sidebarListItems.length + visibleDraftSessionCount > 0;
  useLayoutEffect(() => {
    // Drag release clears the baseline, so its commit cannot replay the
    // sortable preview; rows glide from their released positions instead.
    // Later thread actions can animate while writes settle.
    // Draft navigation can reveal a frozen row without changing the draft count.
    void sidebarListOrderKey;
    listMotionRef.current?.update(!listMotionPaused && sidebarListHasRows);
  }, [
    listMotionPaused,
    routeDraftIdForRows,
    sidebarListHasRows,
    sidebarListOrderKey,
    visibleDraftSessionCount,
  ]);
  const handleThreadDragOver = useCallback(
    (event: DragOverEvent) => {
      const target = event.over
        ? resolveSidebarDropTarget(sidebarListItems, String(event.active.id), String(event.over.id))
        : null;
      const targetSection = target?.section ?? null;
      // Same section: keep the same object so the sidebar does not re-render mid-drag.
      setDragState((current) =>
        current === null ||
        current.activeKey !== String(event.active.id) ||
        current.targetSection === targetSection
          ? current
          : { ...current, targetSection },
      );
    },
    [sidebarListItems],
  );
  // Manual-mode Pinned header participates in SortableContext so indices match strategy rects; grouped headings are static.
  const sortableIds = useMemo(
    () =>
      sidebarListItems
        .filter((item) => item.kind !== "group" || !groupedSidebar)
        .map(sidebarListItemId),
    [groupedSidebar, sidebarListItems],
  );
  const draggedSettledOrder = useMemo(() => {
    const thread = dragState === null ? undefined : threadByKey.get(dragState.activeKey);
    if (dragState === null || thread === undefined) return [];
    const key = (candidate: EnvironmentThreadShell) =>
      scopedThreadKey(scopeThreadRef(candidate.environmentId, candidate.id));
    return sortSettledThreads([
      ...settledThreads.filter((candidate) => key(candidate) !== dragState.activeKey),
      applySidebarThreadDrop(thread, "settled", dragState.occurredAt),
    ]).map(key);
  }, [dragState, settledThreads, threadByKey]);
  // Working beta: the inbox is time-ordered too, so the preview shows the
  // slot a drop will land in, not the slot under the pointer.
  const draggedActiveOrder = useMemo(() => {
    const thread = dragState === null ? undefined : threadByKey.get(dragState.activeKey);
    if (!activeTimeOrdered || dragState === null || thread === undefined) return undefined;
    const key = (candidate: EnvironmentThreadShell) =>
      scopedThreadKey(scopeThreadRef(candidate.environmentId, candidate.id));
    return sortInboxThreadsByReturn(
      [
        ...activeThreads.filter((candidate) => key(candidate) !== dragState.activeKey),
        applySidebarThreadDrop(thread, "active", dragState.occurredAt),
      ],
      inboxReturns.returnedAt,
    ).map(key);
  }, [activeThreads, activeTimeOrdered, dragState, threadByKey]);
  const sidebarSortingStrategy = useMemo(
    () =>
      createSidebarSortingStrategy({
        items: sidebarListItems,
        enabled: !isContextDrag,
        boundaryLabelHeight: SIDEBAR_DRAG_LABEL_HEIGHT,
        settledOrder: draggedSettledOrder,
        ...(draggedActiveOrder === undefined ? {} : { activeOrder: draggedActiveOrder }),
        settledExpanded: settledShelfExpanded,
        settledVisibleCount,
        routeThreadKey,
        snoozedThreadCount: snoozedThreads.length,
      }),
    [
      draggedActiveOrder,
      draggedSettledOrder,
      isContextDrag,
      routeThreadKey,
      settledShelfExpanded,
      settledVisibleCount,
      sidebarListItems,
      snoozedThreads.length,
    ],
  );
  // Hidden and filtered threads keep their keys. Reserve those slots without
  // including the rows in the visible drop order or writing to them.
  const { pinnedKeysById, activeKeysById } = useMemo(
    () => ({
      pinnedKeysById: new Map(
        threads.map((thread) => [
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
          thread.pinOrderKey ?? null,
        ]),
      ),
      activeKeysById: new Map(
        threads.map((thread) => [
          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
          thread.activeOrderKey ?? null,
        ]),
      ),
    }),
    [threads],
  );
  const draggedThreadKey = dragState?.activeKey;
  const draggedFromSection = dragState?.activeSection;
  const dragActivationY = dragState?.activationY;
  const dndCollisionDetection = useMemo(() => {
    if (draggedThreadKey === undefined || draggedFromSection === undefined)
      return createSidebarCollisionDetection(() => true);
    const source = threadByKey.get(draggedThreadKey);
    if (source === undefined) return createSidebarCollisionDetection(() => false);
    return createSidebarCollisionDetection(
      (id) => {
        const target = resolveSidebarDropTarget(sidebarListItems, draggedThreadKey, id);
        if (target === null) return false;
        return (
          planSidebarThreadDrop({
            activeKey: draggedThreadKey,
            activeSection: draggedFromSection,
            activePinned: source.pinnedAt != null,
            activeSettled: source.settledOverride === "settled",
            supportsSettlement:
              serverConfigs.get(source.environmentId)?.environment.capabilities.threadSettlement ===
              true,
            target,
            pinnedOrder: pinnedKeys,
            pinnedKeysById,
            reorderableKeys: draggableThreadKeys,
            activeOrder: activeKeys,
            activeKeysById,
            activeReorderableKeys: activeReorderableThreadKeys,
            activeTimeOrdered,
          }).kind !== "none"
        );
      },
      {
        items: sidebarListItems,
        activationY: dragActivationY ?? null,
      },
    );
  }, [
    activeKeysById,
    pinnedKeysById,
    serverConfigs,
    activeKeys,
    activeReorderableThreadKeys,
    draggedThreadKey,
    draggedFromSection,
    dragActivationY,
    draggableThreadKeys,
    pinnedKeys,
    sidebarListItems,
    threadByKey,
    activeTimeOrdered,
  ]);
  const handleThreadDragEnd = useCallback(
    (event: DragEndEvent) => {
      const activeKey = String(event.active.id);
      const activeSection = sectionByThreadKey.get(activeKey);
      const target =
        event.over === null
          ? null
          : resolveSidebarDropTarget(sidebarListItems, activeKey, String(event.over.id));
      const activeThread = threadByKey.get(activeKey);
      if (activeSection === undefined || target === null || activeThread === undefined) return;
      const threadRef = scopeThreadRef(activeThread.environmentId, activeThread.id);
      const plan = planSidebarThreadDrop({
        activeKey,
        activeSection,
        activePinned: activeThread.pinnedAt != null,
        activeSettled: activeThread.settledOverride === "settled",
        supportsSettlement:
          serverConfigs.get(activeThread.environmentId)?.environment.capabilities
            .threadSettlement === true,
        target,
        pinnedOrder: pinnedKeys,
        pinnedKeysById,
        reorderableKeys: draggableThreadKeys,
        activeOrder: activeKeys,
        activeKeysById,
        activeReorderableKeys: activeReorderableThreadKeys,
        activeTimeOrdered,
      });
      if (plan.kind === "none") return;
      if (plan.kind === "settle" && settlingThreadKeysRef.current.has(activeKey)) return;
      const assignments =
        plan.kind === "pin"
          ? [
              ...(plan.orderKey === undefined ? [] : [{ id: activeKey, orderKey: plan.orderKey }]),
              ...plan.extraAssignments,
            ]
          : plan.kind === "reorder-pinned" || plan.kind === "move-active"
            ? plan.assignments
            : [];
      // A drop rewrites the dragged row and every row it renumbers, so all of
      // them must be writable before any of them changes.
      if (
        !checkThreadOperations(
          [activeKey, ...assignments.map(({ id }) => id)].flatMap((key) => {
            const thread = threadByKey.get(key);
            return thread ? [thread] : [];
          }),
        )
      )
        return;
      const drop = {
        key: activeKey,
        sourceSection: activeSection,
        section: target.section,
        occurredAt: new Date().toISOString(),
        clearsSnooze:
          plan.kind === "pin" ||
          plan.kind === "settle" ||
          (plan.kind === "move-active" && plan.unsnooze),
        order: plan.kind === "settle" ? null : plan.order,
        keysAtDrop: target.section === "active" ? activeKeysById : pinnedKeysById,
        assignedKeys: new Map(assignments.map(({ id, orderKey }) => [id, orderKey])),
      };
      setOptimisticDrop(drop);
      void (async () => {
        const run = async (
          operation: Promise<AtomCommandResult<unknown, unknown>>,
          title: string,
        ) => {
          const result = await operation;
          if (result._tag === "Success") return true;
          // A late failure must not cancel a newer drag's preview.
          setOptimisticDrop((current) => (current === drop ? null : current));
          if (!isAtomCommandInterrupted(result)) {
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title,
                ...userErrorToastFields(error),
              }),
            );
          }
          return false;
        };
        switch (plan.kind) {
          case "settle": {
            settlingThreadKeysRef.current.add(activeKey);
            const navigateAfterSettle = planForwardNavigation(activeKey);
            const settled = await run(
              settleThread(threadRef),
              "Could not mark the chat as done",
            ).finally(() => settlingThreadKeysRef.current.delete(activeKey));
            if (
              settled &&
              shouldNavigateAfterThreadPark({
                threadKey: activeKey,
                currentThreadKey: routeThreadKeyRef.current,
                action: "settle",
                now: new Date().toISOString(),
                thread: readThreadShell(threadRef),
              })
            )
              navigateAfterSettle?.();
            return;
          }
          case "move-active":
            // The drag expresses unpin intent; button/menu confirmation is unchanged.
            if (plan.unpin && !(await run(unpinThread(threadRef), "Could not unpin chat"))) return;
            if (
              plan.unsettle &&
              !(await run(unsettleThread(threadRef), "Could not mark the chat as not done"))
            )
              return;
            if (
              plan.unsnooze &&
              !(await run(unsnoozeThread(threadRef), "Could not bring the chat back"))
            )
              return;
            break;
          case "pin":
            if (
              !(await run(
                pinThread(
                  threadRef,
                  plan.orderKey === undefined ? {} : { orderKey: plan.orderKey },
                ),
                "Could not pin chat",
              ))
            )
              return;
            break;
          case "reorder-pinned":
            break;
        }
        // Stop on failure; each successful key write remains a valid placement.
        const keyWrites = plan.kind === "pin" ? plan.extraAssignments : plan.assignments;
        for (const assignment of keyWrites) {
          const thread = threadByKey.get(assignment.id);
          if (thread === undefined) continue;
          if (
            !(await run(
              (plan.kind === "move-active" ? reorderActiveThread : reorderPinnedThread)(
                scopeThreadRef(thread.environmentId, thread.id),
                assignment.orderKey,
              ),
              plan.kind === "move-active"
                ? "Could not reorder active chats"
                : "Could not reorder pinned chats",
            ))
          )
            return;
        }
      })();
    },
    [
      activeKeysById,
      pinnedKeysById,
      serverConfigs,
      activeKeys,
      activeReorderableThreadKeys,
      draggableThreadKeys,
      pinThread,
      pinnedKeys,
      planForwardNavigation,
      reorderPinnedThread,
      reorderActiveThread,
      sectionByThreadKey,
      settleThread,
      sidebarListItems,
      threadByKey,
      unpinThread,
      unsettleThread,
      unsnoozeThread,
      activeTimeOrdered,
    ],
  );
  // One snooze per thread at a time — same double-dispatch guard as settle.
  const snoozingThreadKeysRef = useRef(new Set<string>());
  const performSnooze = useCallback(
    async (
      threadRef: ScopedThreadRef,
      preset: Pick<SnoozePreset, "snoozedUntil">,
      opts: { coSnoozingKeys?: ReadonlySet<string> } = {},
    ) => {
      const threadKey = scopedThreadKey(threadRef);
      if (snoozingThreadKeysRef.current.has(threadKey)) {
        return { status: "skipped" } as const;
      }
      // Snoozing the open thread moves you forward, same as settle:
      // both park the thread you're done with for now.
      const navigateAfterSnooze = planForwardNavigation(threadKey, opts.coSnoozingKeys);
      snoozingThreadKeysRef.current.add(threadKey);
      // A promise chain, not try/finally, for the same reason as attemptSettle.
      return snoozeThread(threadRef, preset.snoozedUntil)
        .then((result) => {
          if (result._tag === "Failure") {
            // Never navigate away from a thread that did not snooze.
            return isAtomCommandInterrupted(result)
              ? ({ status: "interrupted" } as const)
              : ({ status: "failure", error: squashAtomCommandFailure(result) } as const);
          }
          // Only move forward if the user is still on the snoozed thread:
          // a navigation made during the await wins over ours.
          if (
            shouldNavigateAfterThreadPark({
              threadKey,
              currentThreadKey: routeThreadKeyRef.current,
              action: "snooze",
              now: new Date().toISOString(),
              thread: readThreadShell(threadRef),
            })
          ) {
            navigateAfterSnooze?.();
          }
          return { status: "success" } as const;
        })
        .finally(() => {
          snoozingThreadKeysRef.current.delete(threadKey);
        });
    },
    [planForwardNavigation, snoozeThread],
  );
  const attemptSnooze = useCallback(
    (
      threadRef: ScopedThreadRef,
      preset: Pick<SnoozePreset, "snoozedUntil">,
      opts: { coSnoozingKeys?: ReadonlySet<string> } = {},
    ) => {
      void (async () => {
        const outcome = await performSnooze(threadRef, preset, opts);
        if (outcome.status === "failure") {
          toastManager.add(
            stackedThreadToast({
              type: "error",
              title: "Could not snooze chat",
              description: outcome.error instanceof Error ? outcome.error.message : "Try again.",
            }),
          );
          return;
        }
      })();
    },
    [performSnooze],
  );

  const removeFromSelection = useThreadSelectionStore((s) => s.removeFromSelection);
  const handleMultiSelectContextMenu = useCallback(
    async (position: { x: number; y: number }) => {
      const api = readLocalApi();
      if (!api) return;
      // One exact actionable set: keys whose rows are actually rendered
      // right now. Selections can outlive their rows (settled-tail paging,
      // thread deletion elsewhere) and the menu labels must count only what
      // the actions will touch.
      const selectedThreadKeys = [...useThreadSelectionStore.getState().selectedThreadKeys];
      const threadKeys = selectedThreadKeys.filter((threadKey) =>
        threadByKeyRef.current.has(threadKey),
      );
      if (threadKeys.length === 0) return;
      const count = threadKeys.length;
      // Snooze (N) is offered when every selected thread can actually take
      // it — a mixed selection with blocked-on-you work would half-apply.
      const selectionNow = new Date();
      const selectedThreads = threadKeys.flatMap((threadKey) => {
        const thread = threadByKeyRef.current.get(threadKey);
        return thread ? [thread] : [];
      });
      const settlingThreads = selectedThreads.filter(
        (thread) => thread.settledOverride !== "settled",
      );
      const canSnoozeSelection = selectedThreads.every(
        (thread) =>
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadSnooze === true &&
          canSnooze(thread, { now: selectionNow.toISOString() }),
      );
      const titleRegenerationThreads = selectedThreads.filter(
        (thread) =>
          serverConfigs.get(thread.environmentId)?.environment.capabilities
            .threadTitleRegeneration === true,
      );
      const regeneratableTitleThreads = titleRegenerationThreads.filter(
        (thread) => thread.titleRegeneration == null,
      );
      const titleRegenerationMenuItem = buildBulkTitleRegenerationContextMenuItem({
        supportedCount: titleRegenerationThreads.length,
        actionableCount: regeneratableTitleThreads.length,
      });
      // Unpin (k) counts only the pinned rows in pin-capable environments —
      // on a mixed selection the unpinned rows are untouched, and the item
      // is omitted entirely when nothing selected is pinned.
      const pinnedSelectedThreads = selectedThreads.filter(
        (thread) =>
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadPinning ===
            true && thread.pinnedAt != null,
      );
      const unpinMenuItem = buildBulkUnpinContextMenuItem({
        pinnedCount: pinnedSelectedThreads.length,
      });
      // Presets sync across environments, so the first selected thread's stand for all.
      const snoozePresets = resolveSnoozePresets(
        new Date(),
        timestampFormat,
        selectedThreads[0]!.environmentId,
      );
      const clicked = await settlePromise(() =>
        api.contextMenu.show(
          [
            ...(unpinMenuItem
              ? [{ ...unpinMenuItem, disabled: !canOperateThreads(pinnedSelectedThreads) }]
              : []),
            {
              id: "settle",
              label: `Archive (${count})`,
              disabled: settlingThreads.length === 0 || !canOperateThreads(settlingThreads),
            },
            ...(canSnoozeSelection
              ? [
                  {
                    id: "snooze",
                    label: `Snooze (${count})`,
                    disabled: !canOperateThreads(selectedThreads),
                    children: [
                      ...snoozePresets.map((preset) => ({
                        id: `snooze:${preset.id}`,
                        label: `${preset.label} (${preset.whenLabel})`,
                        disabled: !canOperateThreads(selectedThreads),
                      })),
                      {
                        id: "snooze:custom",
                        label: "Custom…",
                        separatorBefore: snoozePresets.length > 0,
                        disabled: !canOperateThreads(selectedThreads),
                      },
                    ],
                  },
                ]
              : []),
            ...(titleRegenerationMenuItem
              ? [
                  {
                    ...titleRegenerationMenuItem,
                    disabled:
                      titleRegenerationMenuItem.disabled ||
                      !canOperateThreads(regeneratableTitleThreads),
                  },
                ]
              : []),
            { id: "mark-unread", label: `Mark unread (${count})` },
            {
              id: "delete",
              label: `Delete (${count})`,
              destructive: true,
              disabled: !canOperateThreads(selectedThreads),
            },
          ],
          position,
        ),
      );
      if (clicked._tag === "Failure" || clicked.value === null) return;
      const actionTargets =
        clicked.value === "unpin"
          ? pinnedSelectedThreads
          : clicked.value === "regenerate-title"
            ? regeneratableTitleThreads
            : clicked.value === "settle"
              ? settlingThreads.flatMap((thread) => {
                  const current = threadByKeyRef.current.get(
                    scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
                  );
                  return current && current.settledOverride !== "settled" ? [current] : [];
                })
              : selectedThreads;
      if (clicked.value === "settle" && actionTargets.length === 0) return;
      if (clicked.value !== "mark-unread" && !checkThreadOperations(actionTargets)) return;
      if (clicked.value?.startsWith("snooze:")) {
        const preset =
          clicked.value === "snooze:custom"
            ? await requestCustomSnooze()
            : pickSnoozePreset(
                snoozePresets,
                clicked.value.slice("snooze:".length),
                timestampFormat,
                selectedThreads[0]!.environmentId,
              );
        if (preset) {
          // Post-snooze navigation must skip threads snoozing in this same
          // batch — they are all leaving the card block together.
          const coSnoozingKeys = new Set(threadKeys);
          clearSelection();
          const outcomes = await Promise.all(
            selectedThreads.map(async (thread) => {
              const threadRef = scopeThreadRef(thread.environmentId, thread.id);
              const outcome = await performSnooze(threadRef, preset, { coSnoozingKeys });
              return { outcome, threadRef };
            }),
          );
          const snoozedThreadRefs = outcomes.flatMap(({ outcome, threadRef }) =>
            outcome.status === "success" ? [threadRef] : [],
          );
          const failures = outcomes.flatMap(({ outcome }) =>
            outcome.status === "failure" ? [outcome.error] : [],
          );

          if (failures.length > 0) {
            const firstError = failures[0];
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title:
                  snoozedThreadRefs.length > 0
                    ? `Could not snooze ${failures.length} chat${failures.length === 1 ? "" : "s"}`
                    : "Could not snooze chats",
                description: firstError instanceof Error ? firstError.message : "Try again.",
              }),
            );
          }
        }
        return;
      }
      if (clicked.value === "unpin") {
        // Each unpin reports its own failure, like the single-row action.
        for (const thread of pinnedSelectedThreads) {
          attemptUnpin(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      }
      if (clicked.value === "regenerate-title") {
        for (const thread of regeneratableTitleThreads) {
          const result = await updateThreadMetadata({
            environmentId: thread.environmentId,
            input: { threadId: thread.id, regenerateTitle: true },
          });
          if (result._tag === "Success") continue;
          if (!isAtomCommandInterrupted(result)) {
            const error = squashAtomCommandFailure(result);
            toastManager.add(
              stackedThreadToast({
                type: "error",
                title: "Could not regenerate chat titles",
                ...userErrorToastFields(error),
              }),
            );
          }
          return;
        }
        clearSelection();
        return;
      }
      if (clicked.value === "settle") {
        settleThreads(
          actionTargets.map((thread) =>
            scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id)),
          ),
        );
        clearSelection();
        return;
      }
      if (clicked.value === "mark-unread") {
        for (const threadKey of threadKeys) {
          const thread = threadByKeyRef.current.get(threadKey);
          if (thread) markThreadUnread(scopeThreadRef(thread.environmentId, thread.id));
        }
        clearSelection();
        return;
      }
      if (clicked.value !== "delete") return;
      const confirmed = await settlePromise(() =>
        api.dialogs.confirm(
          [
            `Delete ${count} thread${count === 1 ? "" : "s"}?`,
            "This permanently clears conversation history for these chats.",
          ].join("\n"),
          { variant: "destructive" },
        ),
      );
      if (confirmed._tag === "Failure" || !confirmed.value) return;
      if (
        !checkThreadOperations(
          threadKeys.flatMap((threadKey) => {
            const thread = threadByKeyRef.current.get(threadKey);
            return thread ? [thread] : [];
          }),
        )
      )
        return;
      const { deletedThreadKeys, firstFailure } = await deleteSelectedThreadEntries({
        entries: threadKeys.map((threadKey) => ({ threadKey })),
        delete: async ({ threadKey }, deletedThreadKeys) => {
          const thread = threadByKeyRef.current.get(threadKey);
          if (!thread) return null;
          return deleteThread(scopeThreadRef(thread.environmentId, thread.id), {
            deletedThreadKeys,
          });
        },
      });
      if (firstFailure !== null) {
        const firstError = squashAtomCommandFailure(firstFailure);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: "Could not delete chats",
            ...userErrorToastFields(firstError),
          }),
        );
      }
      removeFromSelection(
        getThreadKeysToDeselectAfterDelete(selectedThreadKeys, deletedThreadKeys, (threadKey) => {
          const threadRef = parseScopedThreadKey(threadKey);
          return threadRef !== null && readThreadShell(threadRef) !== null;
        }),
      );
    },
    [
      attemptUnpin,
      clearSelection,
      deleteThread,
      markThreadUnread,
      performSnooze,
      removeFromSelection,
      serverConfigs,
      settleThreads,
      updateThreadMetadata,
      timestampFormat,
    ],
  );

  const handleDraftContextMenu = useCallback(
    (draftId: DraftId, position: { x: number; y: number }) => {
      void (async () => {
        const api = readLocalApi();
        const session = useComposerDraftStore.getState().getDraftSession(draftId);
        if (!api || !session || session.promotedTo) return;
        const projectGroup = projectGroupsRef.current.find((group) =>
          group.memberProjectRefs.some(
            (ref) =>
              ref.environmentId === session.environmentId && ref.projectId === session.projectId,
          ),
        );
        const workspacePath =
          session.worktreePath ??
          projectByKey.get(`${session.environmentId}:${session.projectId}`)?.workspaceRoot;
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            buildDraftActionMenuItems({
              hasPath: Boolean(workspacePath),
              hasBranch: Boolean(session.branch),
              hasProject: projectGroup != null,
            }),
            position,
          ),
        );
        if (clicked._tag === "Failure") return;
        switch (clicked.value) {
          case "project-settings":
            if (projectGroup) openProjectSettings(projectGroup);
            return;
          case "copy-path":
            if (workspacePath) copyPathToClipboard(workspacePath, { path: workspacePath });
            return;
          case "copy-branch":
            if (session.branch) copyBranchToClipboard(session.branch, { branch: session.branch });
            return;
          case "discard": {
            // The menu can stay open while the draft sends; discarding a
            // promoting draft would strand the send.
            const current = useComposerDraftStore.getState().getDraftSession(draftId);
            if (current && !current.promotedTo) discardComposerDraft(draftId);
            return;
          }
        }
      })();
    },
    [copyBranchToClipboard, copyPathToClipboard, openProjectSettings, projectByKey],
  );

  const handleThreadContextMenu = useCallback(
    (
      threadRef: ScopedThreadRef,
      position: { x: number; y: number },
      listed?: EnvironmentThreadShell,
    ) => {
      void (async () => {
        const api = readLocalApi();
        if (!api) return;
        const threadKey = scopedThreadKey(threadRef);
        const selectionState = useThreadSelectionStore.getState();
        if (selectionState.hasSelection() && selectionState.selectedThreadKeys.has(threadKey)) {
          await handleMultiSelectContextMenu(position);
          return;
        }
        // The Projects view also lists chats that sit in a folded section of the full list.
        const thread = threadByKeyRef.current.get(threadKey) ?? listed;
        if (!thread) return;
        const threadWorkspacePath =
          thread.worktreePath ??
          projectByKey.get(`${thread.environmentId}:${thread.projectId}`)?.workspaceRoot ??
          null;
        // Un-settle pins the thread active until real activity clears the pin.
        // Environments without
        // the settlement capability get no lifecycle items at all.
        const supportsSettlement =
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadSettlement ===
          true;
        const supportsSnooze =
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadSnooze === true;
        const supportsPinning =
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadPinning === true;
        const supportsStarring =
          serverConfigs.get(thread.environmentId)?.environment.capabilities.threadStarring === true;
        const supportsAutoSettleOptOut =
          serverConfigs.get(thread.environmentId)?.environment.capabilities
            .threadAutoSettleOptOut === true;
        const supportsTitleRegeneration =
          serverConfigs.get(thread.environmentId)?.environment.capabilities
            .threadTitleRegeneration === true;
        const isRegeneratingTitle = thread.titleRegeneration != null;
        const isSettled = settledThreadKeysRef.current.has(threadKey);
        const isSnoozed = snoozedThreadKeysRef.current.has(threadKey);
        const isPinned = thread.pinnedAt != null;
        // Presets resolve at menu-open time (same as the popover).
        const snoozePresets = resolveSnoozePresets(
          new Date(),
          timestampFormat,
          thread.environmentId,
        );
        const threadProjectGroup =
          projectGroupsRef.current.find((project) =>
            project.memberProjectRefs.some(
              (projectRef) =>
                projectRef.environmentId === thread.environmentId &&
                projectRef.projectId === thread.projectId,
            ),
          ) ?? null;
        const clicked = await settlePromise(() =>
          api.contextMenu.show(
            buildThreadActionMenuItems({
              canOperate: readEnvironmentScope(
                threadRef.environmentId,
                AuthOrchestrationOperateScope,
              ),
              branch: thread.branch ?? null,
              projectFilter: threadProjectGroup
                ? {
                    label: threadProjectGroup.displayName,
                    isActive: projectScopeKeys.includes(threadProjectGroup.projectKey),
                  }
                : null,
              isPoppedOut: threadPopoutsSupported ? isThreadPoppedOut(threadRef) : null,
              isPinned,
              isStarred: thread.starredAt != null,
              isSettled,
              autoSettleEnabled: thread.autoSettleDisabledAt == null,
              isSnoozed,
              canSnoozeNow: canSnooze(thread, { now: new Date().toISOString() }),
              isRegeneratingTitle,
              isRunning: !threadRuntimeCanArchive(thread.runtime),
              supports: {
                settlement: supportsSettlement,
                autoSettleOptOut: supportsAutoSettleOptOut,
                snooze: supportsSnooze,
                pinning: supportsPinning,
                starring: supportsStarring,
                titleRegeneration: supportsTitleRegeneration,
              },
              snoozePresets,
            }),
            position,
          ),
        );
        if (clicked._tag === "Failure" || clicked.value === null) return;
        if (threadActionRequiresOperate(clicked.value) && !checkThreadOperations([thread])) return;
        if (clicked.value?.startsWith("snooze:")) {
          const preset =
            clicked.value === "snooze:custom"
              ? await requestCustomSnooze()
              : pickSnoozePreset(
                  snoozePresets,
                  clicked.value.slice("snooze:".length),
                  timestampFormat,
                  thread.environmentId,
                );
          if (preset) attemptSnooze(threadRef, preset);
          return;
        }
        switch (clicked.value) {
          case "popout":
            // Read again: the window can close while the menu is open.
            if (isThreadPoppedOut(threadRef)) closeThreadPopout(threadRef);
            else popOutThread(threadRef);
            return;
          case "filter-by-project":
            // The filter works on the full list, so show that list.
            setListView("chats");
            // This item is the only scope control here, so picking the
            // already-scoped project again is the way back to all projects.
            if (threadProjectGroup) {
              setProjectScopeKeys(
                projectScopeKeys.includes(threadProjectGroup.projectKey)
                  ? []
                  : [threadProjectGroup.projectKey],
              );
            }
            return;
          case "project-settings":
            if (threadProjectGroup) openProjectSettings(threadProjectGroup);
            return;
          case "new-thread-on-branch": {
            // Explicit branch carry-over: reuse the thread's worktree when it
            // has one, otherwise its branch on the local checkout.
            const result = await settlePromise(() =>
              handleNewThreadRef.current(scopeProjectRef(thread.environmentId, thread.projectId), {
                branch: thread.branch,
                worktreePath: thread.worktreePath,
                envMode: thread.worktreePath ? "worktree" : "local",
                startFromOrigin: false,
              }),
            );
            if (result._tag === "Failure") {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Could not create chat",
                  ...userErrorToastFields(error),
                }),
              );
            }
            return;
          }
          case "settle":
            attemptSettle(threadRef);
            return;
          case "unsettle":
            attemptUnsettle(threadRef);
            return;
          case "unsnooze":
            attemptUnsnooze(threadRef);
            return;
          case "pin":
            attemptPin(threadRef);
            return;
          case "unpin":
            attemptUnpin(threadRef);
            return;
          case "star":
          case "unstar": {
            const result = await updateThreadMetadata({
              environmentId: threadRef.environmentId,
              input: { threadId: threadRef.threadId, starred: clicked.value === "star" },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Could not change the star",
                  ...userErrorToastFields(squashAtomCommandFailure(result)),
                }),
              );
            }
            return;
          }
          case "auto-settle:enabled":
          case "auto-settle:disabled": {
            const result = await setThreadAutoSettle(
              threadRef,
              clicked.value === "auto-settle:enabled",
            );
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Could not change the setting. Try again.",
                  ...userErrorToastFields(error),
                }),
              );
            }
            return;
          }
          case "rename":
            startThreadRename(threadRef, thread.title);
            return;
          case "regenerate-title": {
            if (isRegeneratingTitle) return;
            const result = await updateThreadMetadata({
              environmentId: threadRef.environmentId,
              input: { threadId: threadRef.threadId, regenerateTitle: true },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Could not regenerate chat title",
                  ...userErrorToastFields(error),
                }),
              );
            }
            return;
          }
          case "regenerate-title-hint":
            if (isRegeneratingTitle) return;
            openRegenerateTitleHint(threadRef);
            return;
          case "mark-unread":
            markThreadUnread(threadRef);
            return;
          case "copy-path":
            if (!threadWorkspacePath) {
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Path unavailable",
                  description: "This chat has no project folder path to copy.",
                }),
              );
              return;
            }
            copyPathToClipboard(threadWorkspacePath, { path: threadWorkspacePath });
            return;
          case "copy-branch":
            if (thread.branch) {
              copyBranchToClipboard(thread.branch, { branch: thread.branch });
            }
            return;
          case "copy-thread-id":
            copyThreadIdToClipboard(thread.id, { threadId: thread.id });
            return;
          case "archive": {
            let didArchive = false;
            const result = await archiveThread(threadRef, {
              onArchived: () => {
                didArchive = true;
              },
            });
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: didArchive
                    ? "Thread archived, but navigation failed"
                    : "Failed to archive thread",
                  ...userErrorToastFields(error),
                }),
              );
              return;
            }
            return;
          }
          case "delete": {
            const confirmed = await settlePromise(() =>
              api.dialogs.confirm(
                [
                  `Delete chat "${thread.title}"?`,
                  "This permanently clears conversation history for this chat.",
                ].join("\n"),
                { variant: "destructive" },
              ),
            );
            if (confirmed._tag === "Failure" || !confirmed.value) return;
            const result = await deleteThread(threadRef);
            if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
              const error = squashAtomCommandFailure(result);
              toastManager.add(
                stackedThreadToast({
                  type: "error",
                  title: "Could not delete chat",
                  ...userErrorToastFields(error),
                }),
              );
              return;
            }
            return;
          }
          default:
            return;
        }
      })();
    },
    [
      archiveThread,
      attemptPin,
      attemptSettle,
      attemptSnooze,
      attemptUnpin,
      attemptUnsettle,
      attemptUnsnooze,
      copyBranchToClipboard,
      copyPathToClipboard,
      copyThreadIdToClipboard,
      deleteThread,
      handleMultiSelectContextMenu,
      markThreadUnread,
      openProjectSettings,
      projectScopeKeys,
      projectByKey,
      serverConfigs,
      setListView,
      setProjectScopeKeys,
      setThreadAutoSettle,
      startThreadRename,
      updateThreadMetadata,
      timestampFormat,
    ],
  );

  // Thread jump (cmd+1..9) and prev/next traversal reuse the same commands as
  // v1 — the keybinding layer is shared, only the ordered list differs.
  const routeTerminalOpen = useTerminalUiStateStore((state) =>
    routeThreadRef
      ? selectThreadTerminalUiState(state.terminalUiStateByThreadKey, routeThreadRef).terminalOpen
      : false,
  );
  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || isCommandPaletteOpen() || isModelPickerOpen()) {
        return;
      }
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey
      ) {
        const target = event.target as HTMLElement | null;
        const tagName = target?.tagName;
        const isEditable =
          tagName === "INPUT" ||
          tagName === "TEXTAREA" ||
          tagName === "SELECT" ||
          target?.isContentEditable === true ||
          target?.closest('[contenteditable="true"], [contenteditable=""]') !== null;
        if (
          !isEditable &&
          !isTerminalFocused() &&
          !target?.closest('[role="menu"], [role="listbox"], [role="dialog"]')
        ) {
          // The column is there on every page, and some pages have a search field of their own.
          if (column && document.querySelector('[data-pane="chat"]') === null) return;
          event.preventDefault();
          // The column has the search field only above the full chat list.
          if (column) {
            flushSync(() => {
              setListView("chats");
              useTwoStateStore.getState().setColumnHidden(false);
            });
          }
          threadSearchInputRef.current?.focus();
          threadSearchInputRef.current?.select();
          return;
        }
      }
      const command = resolveShortcutCommand(event, keybindings, {
        platform: navigator.platform,
        context: {
          terminalFocus: isTerminalFocused(),
          terminalOpen: routeTerminalOpen,
          modelPickerOpen: isModelPickerOpen(),
          isWeb: !isElectron,
          isDesktop: isElectron,
        },
      });
      const navigateToThreadKey = (targetThreadKey: string | null) => {
        if (!targetThreadKey) return false;
        const targetThread = threadByKey.get(targetThreadKey);
        if (!targetThread) return false;
        event.preventDefault();
        event.stopPropagation();
        navigateToThread(scopeThreadRef(targetThread.environmentId, targetThread.id));
        return true;
      };
      const traversalDirection = threadTraversalDirectionFromCommand(command);
      if (traversalDirection !== null) {
        navigateToThreadKey(
          resolveAdjacentThreadId({
            threadIds: orderedThreadKeys,
            currentThreadId: routeThreadKey,
            direction: traversalDirection,
          }),
        );
        return;
      }
      const jumpIndex = threadJumpIndexFromCommand(command ?? "");
      if (jumpIndex === null) return;
      navigateToThreadKey(orderedThreadKeys[jumpIndex] ?? null);
    };
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, [
    column,
    keybindings,
    navigateToThread,
    orderedThreadKeys,
    routeTerminalOpen,
    routeThreadKey,
    threadByKey,
  ]);

  // Same predicate as v1: hints show only while the held modifiers exactly
  // match a thread-jump binding. Adding Shift (screenshots) or Alt no
  // longer matches ⌘1..9, so the overlay hides for chords like ⌘⇧4.
  const shortcutModifiers = useShortcutModifierState();
  const terminalFocused = useTerminalFocus();
  const shouldShowJumpHintsNow = shouldShowThreadJumpHintsForModifiers(
    shortcutModifiers,
    keybindings,
    {
      platform: navigator.platform,
      context: {
        terminalFocus: terminalFocused,
        terminalOpen: routeTerminalOpen,
        modelPickerOpen: isModelPickerOpen(),
        isWeb: !isElectron,
        isDesktop: isElectron,
      },
    },
  );
  useEffect(() => {
    updateThreadJumpHintsVisibility(shouldShowJumpHintsNow);
  }, [shouldShowJumpHintsNow, updateThreadJumpHintsVisibility]);

  // The main column has one row style: title, state and time.
  const calm = column !== undefined;
  const showProjects = calm && listView === "projects";
  const shellsLive = useAtomValue(allReachableShellsLiveAtom);
  const projectList = useMemo(
    () =>
      showProjects
        ? buildProjectList({
            groups: projectGroups.filter(
              (group) =>
                !isScratchProject(
                  group,
                  serverConfigs.get(group.environmentId)?.scratchWorkspaceRoot,
                ),
            ),
            threads,
            projectChatOn: (environmentId) =>
              serverConfigs.get(environmentId as never)?.settings.projectChatEnabled === true,
            isAway: (thread) => {
              const key = scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id));
              return settledThreadKeys.has(key) || snoozedThreadKeys.has(key);
            },
            now: Date.parse(nowMinute),
          })
        : null,
    [
      nowMinute,
      projectGroups,
      serverConfigs,
      settledThreadKeys,
      showProjects,
      snoozedThreadKeys,
      threads,
    ],
  );

  /** Chats the column cannot show itself: the user's own ones inside a project, and the archive. */
  const hasOtherChats = useMemo(() => {
    if (projectList === null) return false;
    const listed = new Set(projectList.loose.map(({ thread }) => thread));
    return threads.some(
      (thread) =>
        thread.archivedAt === null &&
        !thread.projectChat &&
        thread.lineage.relationshipToParent !== "subagent" &&
        !listed.has(thread),
    );
  }, [projectList, threads]);

  const showProjectMenu = async (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    startRename: () => void,
  ) => {
    const api = readLocalApi();
    if (!api) return;
    const members = group.memberProjects;
    const disabled = !members.every((member) =>
      readEnvironmentScope(member.environmentId, AuthOrchestrationOperateScope),
    );
    const clicked = await settlePromise(() =>
      api.contextMenu.show(
        [
          { id: "new-chat", label: "New chat" },
          { id: "settings", label: "Settings" },
          { id: "rename", label: "Rename", disabled },
          { id: "delete", label: "Delete", destructive: true, disabled },
        ],
        position,
      ),
    );
    if (clicked._tag === "Failure") return;
    if (clicked.value === "new-chat") startChatIn(group);
    if (clicked.value === "settings") openProjectSettings(group);
    if (clicked.value === "rename") startRename();
    if (clicked.value !== "delete") return;
    const confirmed = await settlePromise(() =>
      api.dialogs.confirm(`${group.displayName}\n${deleteProjectQuestion(members.length)}`, {
        variant: "destructive",
      }),
    );
    if (confirmed._tag === "Success" && confirmed.value) await projectCommands.remove(members);
  };

  const startChatIn = (group: SidebarProjectSnapshot) => {
    const home = projectHome(group, serverConfigs);
    if (isMobile) setOpenMobile(false);
    void newThreadContext.handleNewThread(scopeProjectRef(home.environmentId, home.id));
  };

  const { scratchEnvironmentId, startScratchThread } = useScratchProject();
  // A user with no project can still chat from the main column.
  const scratchTarget =
    column !== undefined && projects.length === 0
      ? scratchEnvironmentId(primaryEnvironmentId)
      : null;
  // New thread defaults to the project you're in (active thread's project,
  // falling back to the top project) — same resolution the command palette
  // uses. The command palette already offers a "New thread in..." submenu
  // for multi-project setups.
  const handleNewThreadClick = useCallback(
    (event?: ReactMouseEvent) => {
      // One project: nothing to pick, create immediately. Shift+click creates
      // directly in the current project even with several projects, skipping
      // the palette picker. A phone has no Shift key: a tap creates in the current project, and the
      // new chat's title still lets the user pick another project.
      if (
        isMobile ||
        shouldCreateNewThreadInCurrentProject(event?.shiftKey ?? false, projectGroups.length)
      ) {
        if (isMobile) setOpenMobile(false);
        void startNewThreadFromContext({
          activeDraftThread: newThreadContext.activeDraftThread,
          activeThread: newThreadContext.activeThread ?? undefined,
          defaultProjectRef: newThreadContext.defaultProjectRef,
          handleNewThread: newThreadContext.handleNewThread,
        });
        return;
      }
      if (isMobile) setOpenMobile(false);
      openCommandPalette({ open: "new-thread-in" });
    },
    [isMobile, newThreadContext, projectGroups.length, setOpenMobile],
  );

  // The button mirrors chat.new: in multi-project setups both route through
  // the command palette's "New thread in..." picker, and in single-project
  // setups both create immediately. In multi-project setups the label is only
  // the picker's shortcut: falling back to chat.newLocal would advertise the
  // same shortcut for both the picker and direct create. In single-project
  // setups both commands create directly, so chat.newLocal is a valid
  // fallback. The second tooltip line (multi-project only) advertises
  // shift+click and its keyboard twin chat.newLocal for direct create.
  const newThreadShortcutLabel =
    shortcutLabelForCommand(keybindings, "chat.new") ??
    (projectGroups.length <= 1 ? shortcutLabelForCommand(keybindings, "chat.newLocal") : undefined);
  const newThreadInProjectShortcutLabel = shortcutLabelForCommand(keybindings, "chat.newLocal");
  return (
    <>
      <ThreadContextDragGhost />
      <WorstCaseToggle />
      {embedded || column ? null : (
        <>
          <SidebarChromeHeader isElectron={isElectron} />
        </>
      )}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <SidebarContent
            data-tour="sidebar-chats"
            className="min-h-full"
            fixedHeader={
              // Lifted above the stage backdrop, whose fade bleeds below the
              // header and would otherwise paint across the search row's outline.
              <SidebarGroup className="z-[1]">
                {column ? (
                  <ColumnNav
                    phone={column === "phone"}
                    newChatLabel={
                      newThreadShortcutLabel ? `New chat (${newThreadShortcutLabel})` : "New chat"
                    }
                    newChatDisabled={projects.length === 0 && scratchTarget === null}
                    onNewChat={(event) =>
                      scratchTarget === null
                        ? handleNewThreadClick(event)
                        : void startScratchThread(scratchTarget)
                    }
                    onNewProject={openNewAiosProject}
                    onLeave={onLeave}
                  />
                ) : null}
                {showProjects ? null : (
                  <SidebarThreadHeader
                    searchFieldRef={headerSearchRef}
                    hasProjects={projectGroups.length > 0}
                    sweep={{
                      environmentId: primaryEnvironmentId,
                      cwd: projects[0]?.workspaceRoot ?? null,
                    }}
                    sortOrder={threadSortOrder}
                    onSortOrderChange={(sidebarThreadSortOrder) =>
                      void updateClientSettings({ sidebarThreadSortOrder })
                    }
                    isProjectScoped={projectScopeKeys.length > 0}
                    needsAttentionOnly={needsAttentionOnly}
                    onNeedsAttentionOnlyChange={(on) => {
                      setNeedsAttentionOnly(on);
                      // The filter works on the full list, so show that list.
                      if (on) setListView("chats");
                    }}
                    starredOnly={starredOnly}
                    onStarredOnlyChange={(on) => {
                      setStarredOnly(on);
                      if (on) setListView("chats");
                    }}
                    hasThreads={allThreads.length > 0}
                    unreadCount={unreadCount}
                    onMarkAllRead={handleMarkAllRead}
                    anySectionExpanded={anySectionExpanded}
                    onToggleCollapseAllSections={handleToggleCollapseAllSections}
                    projectScopeLabel={
                      scopedProjectGroups.length === 0
                        ? "All projects"
                        : scopedProjectGroups.length === 1
                          ? scopedProjectGroups[0]!.displayName
                          : `${scopedProjectGroups.length} projects`
                    }
                    onOpenProjectScope={() => {
                      setListView("chats");
                      suppressNextScopeChangeRef.current = false;
                      dispatchProjectScopeMenu({ type: "open-changed", open: true });
                    }}
                    projectScope={
                      <Combobox
                        items={projectScopeItems}
                        filteredItems={filteredProjectScopeItems}
                        autoHighlight
                        itemToStringLabel={(item) => item.label}
                        isItemEqualToValue={(a, b) => a.value === b.value}
                        open={projectScopeMenuState.open}
                        onOpenChange={(open, eventDetails) => {
                          if (eventDetails.isCanceled) return;
                          if (open) suppressNextScopeChangeRef.current = false;
                          dispatchProjectScopeMenu({ type: "open-changed", open });
                        }}
                        onItemHighlighted={(item) => {
                          highlightedProjectScopeKeyRef.current = item?.value ?? null;
                        }}
                        value={selectedProjectScopeItem}
                        onValueChange={(item, eventDetails) => {
                          if (suppressNextScopeChangeRef.current) {
                            suppressNextScopeChangeRef.current = false;
                            return;
                          }
                          if (!item) return;
                          if (item.value === "all") {
                            setProjectScopeKeys([]);
                          } else if (
                            eventDetails.event instanceof MouseEvent &&
                            eventDetails.event.shiftKey
                          ) {
                            // Canceling skips Base UI's commit, which would freeze the search query, and its close.
                            eventDetails.cancel();
                            toggleProjectScopeKey(item.value);
                          } else {
                            setProjectScopeKeys([item.value]);
                          }
                        }}
                      >
                        <ComboboxPopup
                          align="start"
                          // Anchored to the search field, not the 28px trigger: the
                          // popup opens under the field, is at least as wide as it,
                          // and grows to fit project names up to a cap, past which
                          // the rows truncate.
                          anchor={headerSearchRef}
                          className="max-w-[min(18rem,var(--available-width))] overflow-hidden"
                        >
                          <ComboboxSearchInput
                            aria-label="Search projects"
                            placeholder="Search projects..."
                            value={projectScopeMenuState.query}
                            onKeyDown={(event) => {
                              if (
                                event.defaultPrevented ||
                                event.nativeEvent.isComposing ||
                                event.keyCode === 229 ||
                                event.ctrlKey ||
                                event.altKey ||
                                event.metaKey
                              ) {
                                return;
                              }
                              // Combobox items use virtual focus: keyboard events
                              // stay on this input, not on the highlighted option.
                              const scopeKey = highlightedProjectScopeKeyRef.current;
                              const project = scopeKey
                                ? projectGroupByScopeKey.get(scopeKey)
                                : null;
                              if (event.shiftKey && event.key === "Enter") {
                                if (!project) return;
                                event.preventDefault();
                                toggleProjectScopeKey(project.projectKey);
                                return;
                              }
                              if (
                                event.key !== "ContextMenu" &&
                                !(event.shiftKey && event.key === "F10")
                              ) {
                                return;
                              }
                              if (project) handleProjectSettings(event, project);
                            }}
                            onChange={(event) =>
                              dispatchProjectScopeMenu({
                                type: "query-changed",
                                query: event.target.value,
                              })
                            }
                          />
                          <ComboboxEmpty>No matching projects.</ComboboxEmpty>
                          <ComboboxList aria-multiselectable>
                            {(item: (typeof projectScopeItems)[number]) => {
                              const project = projectGroupByScopeKey.get(item.value) ?? null;
                              const isSelected = project
                                ? projectScopeKeys.includes(item.value)
                                : projectScopeKeys.length === 0;
                              return (
                                <ComboboxItem
                                  key={item.value}
                                  hideIndicator
                                  value={item}
                                  aria-selected={isSelected}
                                  // The icon badge marks selection; Base UI's single value would shade one row.
                                  data-selected={undefined}
                                  onContextMenu={(event) => {
                                    if (project) handleProjectSettings(event, project);
                                  }}
                                >
                                  <ProjectScopeRowIcon isSelected={isSelected}>
                                    {project ? (
                                      <ProjectFavicon
                                        project={project}
                                        className="size-4 shrink-0"
                                      />
                                    ) : (
                                      <FolderIcon className="size-4 shrink-0" />
                                    )}
                                  </ProjectScopeRowIcon>
                                  <span className="min-w-0 flex-1 truncate text-sm">
                                    {item.label}
                                  </span>
                                  {project && showProjectEnvironments ? (
                                    <ProjectEnvironmentBadge
                                      group={project}
                                      primaryEnvironmentId={primaryEnvironmentId}
                                      machineByEnvironmentId={environmentMachineById}
                                    />
                                  ) : null}
                                  {project ? (
                                    <Button
                                      size="icon-xs"
                                      variant="ghost-muted"
                                      tabIndex={-1}
                                      aria-hidden="true"
                                      title={`Project settings for ${project.displayName}`}
                                      className="ml-auto"
                                      onPointerDown={(event) => event.stopPropagation()}
                                      onClick={(event) => {
                                        void handleProjectSettings(event, project);
                                      }}
                                    >
                                      <SettingsIcon className="size-3.5" />
                                    </Button>
                                  ) : null}
                                </ComboboxItem>
                              );
                            }}
                          </ComboboxList>
                        </ComboboxPopup>
                      </Combobox>
                    }
                    onNewProject={column ? openNewAiosProject : openAddProjectCommandPalette}
                    onBack={
                      column
                        ? () => {
                            clearThreadSearch();
                            setListView("projects");
                          }
                        : undefined
                    }
                    onNewThread={handleNewThreadClick}
                    newThreadDisabled={projects.length === 0}
                    newThreadShortcutLabel={newThreadShortcutLabel}
                    newThreadInProjectShortcutLabel={newThreadInProjectShortcutLabel}
                    showNewThreadInProjectHint={projectGroups.length > 1}
                    searchInputRef={threadSearchInputRef}
                    searchQuery={threadSearchQuery}
                    onSearchQueryChange={(value) => {
                      setThreadSearchQuery(value);
                      setActiveSearchResultIndex(0);
                    }}
                    onSearchKeyDown={handleThreadSearchKeyDown}
                    isSearching={isSearchingThreads}
                    searchResultCount={threadSearchResults.length}
                    activeSearchResultIndex={activeSearchResultIndex}
                    onClearSearch={clearThreadSearch}
                    recentSearches={recentSearches}
                    onPickRecentSearch={(value) => {
                      setThreadSearchQuery(value);
                      setActiveSearchResultIndex(0);
                    }}
                  />
                )}
              </SidebarGroup>
            }
          >
            <SidebarGroup className="flex-1" role="presentation">
              {isSearchingThreads ? (
                <SidebarSearchFilters
                  range={searchRange}
                  onRangeChange={setSearchRange}
                  sort={searchSort}
                  onSortChange={setSearchSort}
                />
              ) : null}
              {isSearchingThreads ? (
                threadSearchResults.length > 0 ? (
                  <TooltipProvider
                    key="sidebar-thread-search-tooltips-150"
                    delay={150}
                    closeDelay={0}
                    timeout={400}
                  >
                    <ul
                      id="sidebar-thread-search-results"
                      role="listbox"
                      aria-label="Chat search results"
                      className="flex flex-col gap-px"
                    >
                      {threadSearchResults.map((thread, index) => {
                        const threadKey = scopedThreadKey(
                          scopeThreadRef(thread.environmentId, thread.id),
                        );
                        const dateGroup = searchDateGroupByIndex.get(index);
                        return (
                          <Fragment key={threadKey}>
                            {dateGroup === undefined ? null : (
                              <li
                                role="presentation"
                                className="list-none px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground first:pt-0"
                              >
                                {dateGroup}
                              </li>
                            )}
                            <SidebarSearchResultRow
                              isSettled={settledThreadKeys.has(threadKey)}
                              thread={thread}
                              project={
                                projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ??
                                null
                              }
                              projectDisplayName={
                                projectDisplayNameByKey.get(
                                  `${thread.environmentId}:${thread.projectId}`,
                                ) ?? null
                              }
                              environmentLabel={
                                environmentLabelById.get(thread.environmentId) ?? null
                              }
                              environmentMachine={
                                environmentMachineById.get(thread.environmentId) ?? "server"
                              }
                              providerEntryByInstanceId={
                                providerEntriesByEnvironment.get(thread.environmentId) ??
                                EMPTY_PROVIDER_ENTRIES
                              }
                              isHighlighted={activeSearchResultIndex === index}
                              isRouteActive={routeThreadKey === threadKey}
                              resultId={`sidebar-thread-search-result-${index}`}
                              searchMatch={
                                threadSearchMatchByKey.get(
                                  threadSearchMatchKey({
                                    environmentId: thread.environmentId,
                                    threadId: thread.id,
                                  }),
                                ) ?? null
                              }
                              searchQuery={threadSearchQuery}
                              onHighlight={() => setActiveSearchResultIndex(index)}
                              onSelect={() => selectThreadSearchResult(thread)}
                              onFileDropThreads={handleThreadFileDrop}
                            />
                          </Fragment>
                        );
                      })}
                    </ul>
                    {threadSearchTotalCount > threadSearchMatches.length ? (
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs text-muted-foreground">
                        <span role="status">
                          Showing {threadSearchMatches.length} of {threadSearchTotalCount} chats
                        </span>
                        <Button size="xs" variant="outline" onClick={showMoreSearchResults}>
                          Show more
                        </Button>
                      </div>
                    ) : null}
                  </TooltipProvider>
                ) : (
                  <p
                    role="status"
                    className="px-2 py-6 text-center text-xs text-sidebar-muted-foreground"
                  >
                    {isThreadSearchPending ? "Searching chat messages…" : "No chats found"}
                  </p>
                )
              ) : null}
              {!isSearchingThreads && projectList ? (
                <ProjectList
                  projects={projectList.projects}
                  loose={projectList.loose}
                  loading={!shellsLive}
                  hasOtherChats={hasOtherChats}
                  onShowAllChats={() => setListView("chats")}
                  actions={{
                    activeThreadKey: routeThreadKey,
                    onOpenChat: (ref) => {
                      onLeave?.();
                      navigateToThread(ref);
                    },
                    onChatMenu: handleThreadContextMenu,
                    onOpenProject: ({ group, projectChat }) => {
                      onLeave?.();
                      if (projectChat) {
                        navigateToThread(scopeThreadRef(projectChat.environmentId, projectChat.id));
                      } else {
                        // The first message in this new chat makes it the Project chat.
                        startChatIn(group);
                      }
                    },
                    onProjectMenu: (group, position, startRename) =>
                      void showProjectMenu(group, position, startRename),
                    onRenameProject: (group, title) =>
                      void projectCommands.rename(group.memberProjects, title),
                    renamingKey: renamingThreadKey,
                    onRename: commitThreadRename,
                    onCancelRename: cancelThreadRename,
                    lastVisitedAt: (thread) =>
                      resolveThreadLastVisitedAt(
                        thread.lastVisitedAt,
                        lastVisitedAtById[
                          scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))
                        ],
                      ),
                    describe: (thread) => ({
                      project:
                        projectDisplayNameByKey.get(
                          `${thread.environmentId}:${thread.projectId}`,
                        ) ?? null,
                      account:
                        providerEntriesByEnvironment
                          .get(thread.environmentId)
                          ?.get(
                            thread.runtime?.providerInstanceId ?? thread.modelSelection.instanceId,
                          )?.displayName ?? null,
                    }),
                  }}
                />
              ) : null}
              {!isSearchingThreads && !projectList ? (
                <TooltipProvider
                  key="sidebar-thread-tooltips-150"
                  delay={150}
                  closeDelay={0}
                  timeout={400}
                >
                  <DndContext
                    sensors={dndSensors}
                    autoScroll={!isContextDrag}
                    collisionDetection={dndCollisionDetection}
                    modifiers={[
                      restrictToVerticalAxis,
                      restrictBelowPins,
                      restrictToFirstScrollableAncestor,
                    ]}
                    onDragStart={handleThreadDragStart}
                    onDragOver={handleThreadDragOver}
                    onDragEnd={handleThreadDragEnd}
                  >
                    <SidebarDragLifecycle onUnmount={cancelThreadDrag} />
                    <SortableContext items={sortableIds} strategy={sidebarSortingStrategy}>
                      <ul
                        ref={attachListMotionRef}
                        // VoiceOver treats an exposed list as an interaction boundary,
                        // which hides its rows from ordinary linear navigation. A
                        // presentational list also makes its implicit listitems
                        // presentational while preserving every descendant control.
                        role="presentation"
                        className={cn(
                          "relative flex flex-col gap-px",
                          sidebarListItems.length > 0 && "flex-1",
                          !sidebarView.showTime && "[&_[data-row-part=time]]:hidden",
                          // An action sweep owns the pointer: rows it passes over
                          // neither show hover actions nor open tooltips, even
                          // controls that opt back in, like the Woke pill.
                          actionSweep !== null && "**:pointer-events-none",
                        )}
                      >
                        {(() => {
                          const renderThreadRowInner = (
                            thread: EnvironmentThreadShell,
                            section: SidebarSection,
                            sortable?: SortableThreadRowBag,
                          ) => {
                            const threadKey = scopedThreadKey(
                              scopeThreadRef(thread.environmentId, thread.id),
                            );
                            // Settled and snoozed are the ONLY things that collapse a
                            // row: every other thread is a full card. Density comes
                            // from users (or the auto rules) actually parking work,
                            // not from the sidebar second-guessing what still matters.
                            // Working rows stay cards so their live status shows.
                            const isCard =
                              section === "active" ||
                              section === "pinned" ||
                              section === "working" ||
                              section === "subagents";
                            const rowVariant = calm
                              ? "calm"
                              : isCard && sidebarView.density === "comfortable"
                                ? "card"
                                : "slim";
                            return (
                              <SidebarThreadRow
                                // Fade between card and compact rows while the outer
                                // sortable wrapper keeps its identity during a drag.
                                key={`${threadKey}:${rowVariant}`}
                                thread={thread}
                                variant={rowVariant}
                                // Snoozed rows wake, settled rows un-settle, and cards settle.
                                variantAction={
                                  section === "snoozed"
                                    ? "unsnooze"
                                    : section === "settled"
                                      ? "unsettle"
                                      : "settle"
                                }
                                settlementSupported={
                                  serverConfigs.get(thread.environmentId)?.environment.capabilities
                                    .threadSettlement === true
                                }
                                snoozeSupported={
                                  serverConfigs.get(thread.environmentId)?.environment.capabilities
                                    .threadSnooze === true
                                }
                                pinningSupported={
                                  serverConfigs.get(thread.environmentId)?.environment.capabilities
                                    .threadPinning === true
                                }
                                isPinned={thread.pinnedAt != null}
                                isStarred={thread.starredAt != null}
                                sortable={sortable}
                                dropVerb={
                                  dragState?.activeKey === threadKey
                                    ? resolveSidebarDropVerb(
                                        dragState.activeSection,
                                        dragTargetSection,
                                      )
                                    : null
                                }
                                dragOverPinned={
                                  dragState?.activeKey === threadKey &&
                                  dragTargetSection === "pinned"
                                }
                                sweepAction={
                                  actionSweep?.keys.has(threadKey) ? actionSweep.action : null
                                }
                                snoozeWakeLabelText={
                                  section === "snoozed" && thread.snoozedUntil != null
                                    ? snoozeWakeLabel(thread.snoozedUntil, {
                                        now: new Date().toISOString(),
                                      })
                                    : null
                                }
                                // All sections: a woken thread can classify straight
                                // into the settled tail (PR merged while snoozed), and
                                // the wake signal must survive the trip. Still-snoozed
                                // rows resolve to null on their own.
                                wokeAt={threadWokeAt(thread, { now: snoozeNow })}
                                isActive={routeThreadKey === threadKey}
                                openPullRequestsInRightPanel={routeThreadRef !== null}
                                jumpLabel={
                                  showJumpHints ? (jumpLabelByKey.get(threadKey) ?? null) : null
                                }
                                currentEnvironmentId={primaryEnvironmentId}
                                environmentLabel={
                                  environmentLabelById.get(thread.environmentId) ?? null
                                }
                                environmentMachine={
                                  environmentMachineById.get(thread.environmentId) ?? "server"
                                }
                                scratchMachineLabel={scratchMachineLabelFor(thread)}
                                project={
                                  projectByKey.get(`${thread.environmentId}:${thread.projectId}`) ??
                                  null
                                }
                                projectDisplayName={
                                  sidebarView.showProject && projectScopeKeys.length !== 1
                                    ? (projectDisplayNameByKey.get(
                                        `${thread.environmentId}:${thread.projectId}`,
                                      ) ?? null)
                                    : null
                                }
                                showActivityLine={sidebarView.showReason}
                                providerEntryByInstanceId={
                                  providerEntriesByEnvironment.get(thread.environmentId) ??
                                  EMPTY_PROVIDER_ENTRIES
                                }
                                timestampFormat={timestampFormat}
                                onThreadClick={handleThreadClick}
                                onThreadActivate={navigateToThread}
                                onStartRename={startThreadRename}
                                onRenameTitleChange={setRenamingTitle}
                                onCommitRename={commitThreadRename}
                                onCancelRename={cancelThreadRename}
                                isRenaming={renamingThreadKey === threadKey}
                                renamingTitle={renamingThreadKey === threadKey ? renamingTitle : ""}
                                onContextMenu={handleThreadContextMenu}
                                onSettle={attemptSettle}
                                onActionSweepStart={startActionSweep}
                                onUnsettle={attemptUnsettle}
                                onSnooze={attemptSnooze}
                                onUnsnooze={attemptUnsnooze}
                                onUnpin={attemptUnpin}
                                onAcknowledgeWoke={acknowledgeWoke}
                                onFileDropThreads={handleThreadFileDrop}
                                changeRequestSnapshot={
                                  changeRequestSnapshotByKey.get(threadKey) ?? null
                                }
                                onChangeRequestSnapshot={setThreadChangeRequestSnapshot}
                              />
                            );
                          };
                          const renderThreadRow = (
                            thread: EnvironmentThreadShell,
                            section: SidebarSection,
                            index: number,
                          ) => {
                            const threadKey = scopedThreadKey(
                              scopeThreadRef(thread.environmentId, thread.id),
                            );
                            return (
                              <SortableThreadRow
                                key={threadKey}
                                id={threadKey}
                                contextDrag={isContextDrag}
                                environmentId={thread.environmentId}
                                disabled={
                                  renamingThreadKey === threadKey ||
                                  !draggableThreadKeys.has(threadKey) ||
                                  optimisticDrop !== null
                                }
                              >
                                {(bag) => (
                                  <LazyThreadRow
                                    threadKey={threadKey}
                                    eager={
                                      index < EAGER_THREAD_ROWS ||
                                      routeThreadKey === threadKey ||
                                      renamingThreadKey === threadKey ||
                                      dragState?.activeKey === threadKey
                                    }
                                    estimatedHeight={
                                      calm
                                        ? column === "phone"
                                          ? 44
                                          : 32
                                        : section === "active" ||
                                            section === "pinned" ||
                                            section === "working" ||
                                            section === "subagents"
                                          ? 92
                                          : 40
                                    }
                                    sortable={bag}
                                  >
                                    {() => renderThreadRowInner(thread, section, bag)}
                                  </LazyThreadRow>
                                )}
                              </SortableThreadRow>
                            );
                          };
                          const from = isContextDrag ? null : (dragState?.activeSection ?? null);
                          const items: ReactNode[] = [
                            <SidebarDraftBlock
                              key="draft-sessions"
                              calm={calm}
                              projectByKey={projectByKey}
                              projectDisplayNameByKey={projectDisplayNameByKey}
                              scopedProjectKeys={scopedProjectKeys}
                              routeDraftId={routeDraftIdForRows}
                              expanded={draftsShelfExpanded}
                              onToggleExpanded={toggleDraftsShelf}
                              showProject={sidebarView.showProject && projectScopeKeys.length !== 1}
                              onNavigateToDraft={navigateToDraft}
                              onDraftContextMenu={handleDraftContextMenu}
                            />,
                          ];
                          let bottomSpacerAdded = false;
                          let threadRowIndex = 0;
                          for (const item of sidebarListItems) {
                            // Working, Snoozed and Archive sit at the bottom of the sidebar.
                            if (
                              !bottomSpacerAdded &&
                              item.kind === "marker" &&
                              (item.marker === "working-header" ||
                                item.marker === "subagents-header" ||
                                item.marker === "snoozed-header" ||
                                item.marker === "settled-header")
                            ) {
                              bottomSpacerAdded = true;
                              items.push(
                                <li
                                  key="bottom-shelf-spacer"
                                  aria-hidden
                                  role="presentation"
                                  className="pointer-events-none min-h-0 flex-1 list-none"
                                />,
                              );
                            }
                            if (item.kind === "thread") {
                              items.push(
                                renderThreadRow(
                                  threadByKey.get(item.key)!,
                                  item.section,
                                  threadRowIndex++,
                                ),
                              );
                              continue;
                            }
                            if (item.kind === "group") {
                              items.push(
                                <SidebarGroupHeading
                                  key={`group:${item.id}`}
                                  calm={calm}
                                  id={item.id}
                                  label={item.label}
                                  count={item.count}
                                  status={item.status}
                                  expanded={collapsedGroupIds[item.id] !== true}
                                  onToggle={() => toggleGroupCollapsed(item.id)}
                                  sortable={!groupedSidebar && item.id === "pinned"}
                                  {...(item.id === "pinned" && dragTargetSection === "pinned"
                                    ? { tone: "accent" as const }
                                    : {})}
                                />,
                              );
                              continue;
                            }
                            switch (item.marker) {
                              case "pinned-header":
                                items.push(
                                  <SidebarDragBoundary
                                    key="pinned-header"
                                    marker="pinned-header"
                                    label="Pinned"
                                    visible={from !== null && pinnedThreads.length === 0}
                                    isDropTarget={dragTargetSection === "pinned"}
                                  />,
                                );
                                break;
                              case "pinned-divider":
                                items.push(
                                  <SidebarDragBoundary
                                    key="pinned-divider"
                                    marker="pinned-divider"
                                    label="Active"
                                    visible={from !== null}
                                    isDropTarget={dragTargetSection === "active"}
                                  />,
                                );
                                break;
                              case "active-placeholder":
                                items.push(
                                  <SidebarSectionPlaceholder
                                    key="active-placeholder"
                                    marker="active-placeholder"
                                    label="Active"
                                    showHint={
                                      from !== null &&
                                      (activeThreads.length === 0 ||
                                        (from === "active" &&
                                          activeThreads.length === 1 &&
                                          dragTargetSection !== null &&
                                          dragTargetSection !== "active"))
                                    }
                                    isDropTarget={dragTargetSection === "active"}
                                  />,
                                );
                                break;
                              case "working-header":
                                items.push(
                                  <SidebarSectionHeader
                                    key="working-shelf-header"
                                    calm={calm}
                                    marker="working-header"
                                    label="Working"
                                    count={workingThreads.length}
                                    toggle={{
                                      expanded: workingShelfExpanded,
                                      onToggle: toggleWorkingShelf,
                                    }}
                                  />,
                                );
                                break;
                              case "subagents-header":
                                items.push(
                                  <SidebarSectionHeader
                                    key="subagents-shelf-header"
                                    calm={calm}
                                    marker="subagents-header"
                                    label="Subagents"
                                    count={subagentThreads.length}
                                    toggle={{
                                      expanded: subagentsShelfExpanded,
                                      onToggle: toggleSubagentsShelf,
                                    }}
                                  />,
                                );
                                break;
                              case "snoozed-header":
                                items.push(
                                  <SidebarSectionHeader
                                    key="snoozed-shelf-header"
                                    calm={calm}
                                    marker="snoozed-header"
                                    label="Snoozed"
                                    count={snoozedThreads.length}
                                    toggle={{
                                      expanded: snoozedShelfExpanded,
                                      onToggle: toggleSnoozedShelf,
                                    }}
                                  />,
                                );
                                break;
                              case "settled-header":
                                items.push(
                                  <SidebarSectionHeader
                                    key="settled-shelf-header"
                                    calm={calm}
                                    marker="settled-header"
                                    label="Archive"
                                    count={settledThreads.length}
                                    dragging={from !== null}
                                    isDropTarget={dragTargetSection === "settled"}
                                    toggle={{
                                      expanded: settledShelfExpanded,
                                      onToggle: toggleSettledShelf,
                                    }}
                                  />,
                                );
                                break;
                              case "settled-placeholder":
                                items.push(
                                  <SidebarSectionPlaceholder
                                    key="settled-placeholder"
                                    marker="settled-placeholder"
                                    label="Archive"
                                    showHint={
                                      from !== null &&
                                      (renderedSettledThreads.length === 0 ||
                                        (from === "settled" &&
                                          renderedSettledThreads.length === 1 &&
                                          dragTargetSection !== null &&
                                          dragTargetSection !== "settled"))
                                    }
                                    isDropTarget={dragTargetSection === "settled"}
                                  />,
                                );
                                break;
                            }
                          }
                          return items;
                        })()}
                        {settledShelfExpanded && hiddenSettledCount > 0 ? (
                          <li className="list-none">
                            <button
                              type="button"
                              onClick={showMoreSettled}
                              className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
                            >
                              {/* Plus means "add"; a chevron reveals more. */}
                              <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
                              Show {Math.min(hiddenSettledCount, SETTLED_TAIL_PAGE_COUNT)} more
                            </button>
                          </li>
                        ) : null}
                      </ul>
                    </SortableContext>
                  </DndContext>
                </TooltipProvider>
              ) : null}
              {!isSearchingThreads &&
              !projectList &&
              pinnedThreads.length +
                activeThreads.length +
                workingThreads.length +
                subagentThreads.length +
                snoozedThreads.length +
                settledThreads.length ===
                0 &&
              (needsAttentionOnly || starredOnly || visibleDraftSessionCount === 0) ? (
                <div className="flex flex-col items-center gap-2 px-2 py-6 text-center text-xs text-muted-foreground/60">
                  {needsAttentionOnly || starredOnly ? (
                    <>
                      <span>
                        {starredOnly
                          ? "No starred chats here"
                          : "No chats need attention right now"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNeedsAttentionOnly(false);
                          setStarredOnly(false);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        Show all chats
                      </button>
                    </>
                  ) : projects.length === 0 ? (
                    <>
                      <span>No projects yet</span>
                      <button
                        type="button"
                        onClick={openAddProjectCommandPalette}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-sidebar-border px-2.5 py-1 text-2xs font-medium text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                      >
                        <PlusIcon className="-mx-0.5 size-3" />
                        Add project
                      </button>
                    </>
                  ) : scopedProjectGroups.length > 1 ? (
                    "No chats in these projects yet. Press New chat to start one."
                  ) : scopedProjectGroups[0] ? (
                    `No chats in ${scopedProjectGroups[0].displayName} yet. Press New chat to start one.`
                  ) : (
                    "No chats yet. Press New chat to start one."
                  )}
                </div>
              ) : null}
            </SidebarGroup>
          </SidebarContent>
        </div>
      </div>
      <SidebarChromeFooter />
    </>
  );
}
