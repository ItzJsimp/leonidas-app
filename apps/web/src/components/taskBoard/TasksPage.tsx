import { useSearch } from "@tanstack/react-router";
import {
  CircleCheckIcon,
  CloudUploadIcon,
  ListChecksIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAtomValue } from "@effect/atom-react";

import { useStableCallback } from "~/hooks/useStableCallback";
import { WorkspacePageContainer } from "~/components/WorkspacePageContainer";
import { WindowHeader } from "~/components/twoState/WindowHeader";
import { useClaimShellCorner } from "~/components/shellCorner/shellCornerHost";
import { DRAWER_BELOW_WIDTH } from "~/components/twoState/shellLayout";
import { useViewportWidth } from "~/components/twoState/useViewportWidth";
import { Button } from "~/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { SidebarInset } from "~/components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardCardCreate, workspaceOrgQuery } from "~/state/taskBoard";
import { cn } from "~/lib/utils";
import { NO_COLOR_RULES } from "./colorRules.logic";
import { privateAreaOptions } from "./privateArea.logic";

import { TaskDraftPanel } from "./TaskDraft";
import { TaskDashboardView } from "./TaskDashboard";
import { useHiddenProjects } from "./useHiddenProjects";
import { TaskDetailPanel } from "./TaskDetail";
import { TaskCalendar } from "./TaskCalendar";
import { TaskDataGrid } from "./TaskDataGrid";
import { TaskPeek } from "./TaskPeek";
import { ownerLensLabel } from "./owner.logic";
import { TaskCapPill, TaskScopePicker } from "./TaskScopePicker";
import { TaskShortcutMap } from "./TaskShortcutMap";
import { TaskSkeleton } from "./TaskSkeleton";
import { SavedViewTabs } from "./SavedViewTabs";
import { activeSavedView, savedViewPrefs } from "./savedViews.logic";
import { useSavedViews } from "./useSavedViews";
import { TabScroller, TaskPresetTabs } from "./TaskViewBar";
import { useElementWidth } from "./useElementWidth";
import { useShortcutsEnabled, useTaskShortcuts } from "./useTaskShortcuts";
import { useTaskColumns } from "./useTaskColumns";
import { useTaskLayouts } from "./useTaskLayout";
import { withColumns, type ColumnLayout } from "./taskColumns.logic";
import { PropertyForm, type PropertyFormTarget } from "./PropertyForm";
import { customColumns } from "./taskProperties.logic";
import { useTaskProperties } from "./useTaskProperties";
import { adjacentTaskId, peekModeFor } from "./taskPeek.logic";
import { draftHasText, newDraft, type TaskDraft } from "./taskDraft.logic";
import { activePreset, presetPrefs, type PresetId } from "./taskPresets.logic";
import { TaskControls, TaskFilterChips, TaskSearchField } from "./TaskFilterBar";
import { TaskKanbanView } from "./TaskKanban";
import { TaskPresenceProvider } from "./TaskPresence";
import { RoadmapEmpty } from "./TaskEmptyStates";
import { TaskBulkBar } from "./TaskBulkBar";
import { TaskUndoToast } from "./TaskUndoToast";
import { TaskConflictBanner } from "./TaskConflictBanner";
import { TaskOfflineBanner } from "./TaskOfflineBanner";
import { TaskListView } from "./TaskList";
import { NeedsYouView } from "./NeedsYouView";
import { RequestPanel } from "./RequestPanel";
import { requestsOf } from "./needsYou.logic";
import { ReviewView } from "./ReviewView";
import { keepReview, reviewRevision } from "./reviewView.logic";
import { toggleChecked } from "./bulkSelect.logic";
import { AiosConfirmCard } from "./AiosConfirmCard";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { TaskRoadmapView } from "./TaskRoadmap";
import leonidasRoadmap from "../../../../../project-roadmap.json";
import type { TaskContext } from "./taskBoard.types";
import type { TaskSort, TaskView } from "./taskBoard.logic";
import { movedOrder, moveRank, rerank } from "./taskRank.logic";
import type { RowMove } from "./useRowReorder";
import {
  DEFAULT_TASKS_PREFS,
  openModeFor,
  type OpenMode,
  withOpenMode,
  TASKS_PREFS_KEY,
  activeFilterCount,
  hasTaskTools,
  landingPrefs,
  capBadge,
  parseTasksPrefs,
  prefsForList,
  type FocusList,
  sectionShareState,
  type TaskFocus,
  type TasksPrefs,
  type TasksView,
} from "./tasksPage.logic";
import { ALL_GROUPS, buildListGroups, type GroupOverrides, visibleTaskIds } from "./taskRows";
import { isOpen } from "./taskBoard.logic";
import { NO_FILTERS } from "./taskFilters.logic";
import { PracticeDryRunDialog } from "./PracticeDryRunDialog";
import { PRACTICE_NAME, PRACTICE_SLUG } from "./practice.logic";
import { usePracticeActions } from "./usePracticeActions";
import { useTaskActions } from "./useTaskActions";
import { useTaskBoard } from "./useTaskBoard";

function readSavedPrefs(): TasksPrefs {
  try {
    return landingPrefs(parseTasksPrefs(window.localStorage.getItem(TASKS_PREFS_KEY)));
  } catch {
    return landingPrefs(DEFAULT_TASKS_PREFS);
  }
}

/** The Tasks route: the user's AIOS task cards, sectioned by project, with shared project boards. */
/**
 * Where the selected project stands with collaborators. Open team cards sync on their own about
 * once a minute; "Sync now" pushes them at once.
 */
function SyncStatus(props: {
  readonly state: ReturnType<typeof sectionShareState>;
  readonly canSync: boolean;
  readonly busy: boolean;
  readonly onSync: () => void;
}) {
  const { state } = props;
  if (state.kind === "hidden") return null;
  if (state.kind === "unavailable") {
    return (
      <Tooltip>
        <TooltipTrigger render={<span className="text-xs text-muted-foreground" />}>
          Tasks not shared
        </TooltipTrigger>
        <TooltipPopup>{state.reason}</TooltipPopup>
      </Tooltip>
    );
  }
  if (state.kind === "shared") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <CircleCheckIcon aria-hidden className="size-3.5 text-success-foreground" />
        Synced with collaborators
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
      <span className="tabular-nums">
        {state.count} {state.count === 1 ? "task" : "tasks"} waiting to sync
      </span>
      {props.canSync ? (
        <Button size="compact" variant="outline" disabled={props.busy} onClick={props.onSync}>
          <CloudUploadIcon aria-hidden />
          Sync now
        </Button>
      ) : null}
    </span>
  );
}

export function TasksPage() {
  const [prefs, setPrefs] = useState<TasksPrefs>(readSavedPrefs);
  const { columns, setColumns } = useTaskColumns();
  const { layoutFor, setLayout } = useTaskLayouts();
  const { enabled: shortcutsOn, setEnabled: setShortcutsOn } = useShortcutsEnabled();
  const [shortcutMapOpen, setShortcutMapOpen] = useState(false);
  const [fullPage, setFullPage] = useState(false);
  const { ref: areaRef, width: areaWidth } = useElementWidth<HTMLDivElement>();
  const peekMode = peekModeFor(areaWidth);
  const [query, setQuery] = useState("");
  // A narrow pane opens the search box under the tabs from an icon in the header.
  const [searchOpen, setSearchOpen] = useState(false);
  const [groupFold, setGroupFold] = useState<GroupOverrides>({});
  const [foldGroupBy, setFoldGroupBy] = useState(prefs.groupBy);
  // A new grouping starts with every group at its default.
  if (foldGroupBy !== prefs.groupBy) {
    setFoldGroupBy(prefs.groupBy);
    setGroupFold({});
  }
  // A link (`/tasks?task=<id>`) from a chat, notice or the Command Center opens that task.
  const linkedTask = (useSearch({ strict: false }) as { readonly task?: unknown }).task;
  const [selectedId, setSelectedId] = useState<string | null>(
    typeof linkedTask === "string" ? linkedTask : null,
  );
  // A notice also opens its card when the page is already showing.
  const [seenLink, setSeenLink] = useState(linkedTask);
  if (linkedTask !== seenLink) {
    setSeenLink(linkedTask);
    if (typeof linkedTask === "string") setSelectedId(linkedTask);
  }
  // A new task is a draft held here until Create. It opens in the same peek as a task.
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());

  const practice = usePracticeActions();
  const inPractice = prefs.section === PRACTICE_SLUG;
  // A workspace file names the AIOS folder, so the old folder prompt is only for setups without one.
  const { active: activeWorkspace, scope, scopeReady } = useActiveAiosWorkspace();
  const orgEnvironmentId = usePrimaryEnvironmentId();
  const org = useEnvironmentQuery(
    orgEnvironmentId && scopeReady
      ? workspaceOrgQuery({ environmentId: orgEnvironmentId, input: scope })
      : null,
  ).data?.org;
  const areas = useMemo(() => privateAreaOptions(org?.areas ?? []), [org]);
  const board = useTaskBoard({
    selectedSlug: prefs.section,
    prefs,
    query,
    practiceTasks: practice.tasks,
  });
  const canCreate = useAtomValue(taskBoardCardCreate.permissionAtom(board.environmentId));
  const {
    actions: realActions,
    shareSection,
    isSharingSection,
    undo,
  } = useTaskActions({
    environmentId: board.environmentId,
    member: board.member,
    aiosRoot: board.aiosRoot,
    projects: board.projects,
    selectedSlug: prefs.section,
    refresh: board.refresh,
  });

  const actions = inPractice ? practice.actions : realActions;
  const properties = useTaskProperties(board.environmentId, board.member);
  const [propertyForm, setPropertyForm] = useState<PropertyFormTarget | null>(null);
  const { byProject, save: saveProperty } = properties;
  const { allTasks, refresh: refreshTasks } = board;
  const propertyContext: TaskContext["properties"] = {
    byProject,
    canEdit: properties.canEdit && !inPractice,
    save: async (change) => {
      const problem = await saveProperty(change);
      // A delete also clears the value from the tasks.
      if (problem === null) refreshTasks();
      return problem;
    },
    countValues: (slug, key) =>
      allTasks.filter(
        (task) =>
          task.section.toLowerCase() === slug.toLowerCase() && task.props?.[key] !== undefined,
      ).length,
  };
  const scopeSlugs = prefs.section ? [prefs.section] : prefs.projects;
  const custom = customColumns(byProject, allTasks, scopeSlugs);
  const customLabels = new Map<string, string>(custom.map((column) => [column.id, column.label]));
  const tableColumns = [
    ...columns,
    ...custom.map((column) => column.id).filter((id) => !properties.hidden.includes(id)),
  ];
  const editProperty = (key: string | null, anchor: Element | null) => {
    // An edit opens on a project that has the property; a new one on the project in view.
    const owner = Object.keys(byProject).find(
      (slug) =>
        (scopeSlugs === null || scopeSlugs.some((item) => item.toLowerCase() === slug)) &&
        byProject[slug]?.some((item) => item.key === key),
    );
    const slug = key === null ? (scopeSlugs?.[0] ?? board.projects[0]?.slug ?? "general") : owner;
    if (slug === undefined) return;
    const listed = board.projects.find((item) => item.slug.toLowerCase() === slug.toLowerCase());
    setPropertyForm({ key, slug: listed?.slug ?? slug, anchor });
  };
  const saved = useSavedViews(board.environmentId, board.member);

  useEffect(() => {
    try {
      window.localStorage.setItem(TASKS_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Preferences are a convenience; a full or blocked store must not break the page.
    }
  }, [prefs]);

  const patchPrefs = useCallback((patch: Partial<TasksPrefs>) => {
    setPrefs((current) => ({ ...current, ...patch }));
  }, []);
  // Search lives in the views that list tasks; a shortcut from Dashboard opens the Table first.
  const focusSearch = () => {
    setSearchOpen(true);
    setPrefs((current) => (hasTaskTools(current.view) ? current : { ...current, view: "table" }));
    const focusField = (tries: number) => {
      const field = document.querySelector<HTMLElement>("[data-tasks-search]");
      if (field) field.focus();
      else if (tries > 0) requestAnimationFrame(() => focusField(tries - 1));
    };
    requestAnimationFrame(() => focusField(5));
  };
  const openDraft = (preset: Partial<TaskDraft>) => {
    setSelectedId(null);
    setDiscarding(false);
    setDraft({
      ...newDraft(
        board.projects.some((project) => project.slug === prefs.section) ? prefs.section : null,
      ),
      ...preset,
    });
  };
  const openCreate = () => openDraft({});
  const openShortcutMap = () => setShortcutMapOpen(true);
  useTaskShortcuts({
    enabled: shortcutsOn,
    onSearch: focusSearch,
    onNew: openCreate,
    onHelp: openShortcutMap,
  });
  const selectSection = useCallback(
    (slug: string | null) => {
      patchPrefs({ section: slug, focus: "all" });
      setSelectedId(null);
    },
    [patchPrefs],
  );
  const selectFocus = useCallback(
    (focus: TaskFocus) => {
      patchPrefs({
        ...DEFAULT_TASKS_PREFS,
        focus,
        section: null,
        sort: "due",
        groupBy: "none",
        openIn: prefs.openIn,
        ranks: prefs.ranks,
      });
      setQuery("");
      setSelectedId(null);
    },
    [patchPrefs, prefs.openIn, prefs.ranks],
  );
  const openList = useCallback(
    (list: FocusList) => {
      setQuery("");
      patchPrefs(prefsForList(list));
    },
    [patchPrefs],
  );
  const { hidden, setHidden } = useHiddenProjects();
  const selectTask = (task: TaskView) => {
    // A draft with text asks before it gives way to another task.
    if (draft && draftHasText(draft)) return setDiscarding(true);
    setDraft(null);
    setSelectedId(task.id);
  };
  const closeDraft = () => {
    if (draft && draftHasText(draft)) return setDiscarding(true);
    dropDraft();
  };
  const dropDraft = () => {
    setDraft(null);
    setDiscarding(false);
    setFullPage(false);
  };
  // Stable, so the memoized Review view does not render when the page does.
  const openReviewTask = useStableCallback((taskId: string) => {
    const task = board.allTasks.find((item) => item.id === taskId);
    if (task) selectTask(task);
  });
  const showAllOpen = useStableCallback(() =>
    patchPrefs({ ...presetPrefs("all-open"), view: "table" }),
  );
  const refreshBoard = useStableCallback(() => board.refresh());
  const closeDetail = useCallback(() => {
    setSelectedId(null);
    setFullPage(false);
  }, []);
  const pickPreset = (id: PresetId) => {
    setQuery("");
    patchPrefs({ ...presetPrefs(id), view: hasTaskTools(prefs.view) ? prefs.view : "table" });
    setSelectedId(null);
  };
  // Sorting a column ends the do-next grouping, which has its own order.
  const sortBy = (sort: TaskSort) =>
    setPrefs((current) => ({
      ...current,
      sort,
      groupBy: current.groupBy === "state" ? "none" : current.groupBy,
    }));

  const context = useMemo<TaskContext>(
    () => ({
      member: board.member,
      viewer: board.viewer,
      team: board.team,
      now: board.now,
      aiosRoot: board.aiosRoot,
      projects: board.projects,
      areas,
      properties: propertyContext,
    }),
    [
      board.aiosRoot,
      board.member,
      board.viewer,
      board.team,
      board.now,
      board.projects,
      areas,
      propertyContext,
    ],
  );

  const selectedTask = selectedId
    ? (board.allTasks.find((task) => task.id === selectedId) ?? null)
    : null;
  const roadmapSlug = prefs.section ?? "leonidas-code";
  const roadmap =
    board.roadmaps.find((plan) => plan.projectSlug === roadmapSlug) ??
    (roadmapSlug === "leonidas-code" ? leonidasRoadmap : null);
  // A roadmap's project with no tasks still gets a rail row, so the scope shows as selected.
  const roadmapOnly =
    prefs.view === "roadmap" && roadmap && !board.rail.some((entry) => entry.slug === roadmapSlug)
      ? roadmap.name
      : null;
  const rail = useMemo(
    () => [
      ...board.rail,
      ...(roadmapOnly
        ? [
            {
              slug: roadmapSlug,
              name: roadmapOnly,
              projectId: null,
              repository: null,
              open: 0,
              total: 0,
            },
          ]
        : []),
      {
        slug: PRACTICE_SLUG,
        name: PRACTICE_NAME,
        projectId: null,
        repository: null,
        open: practice.tasks.filter((task) => task.status !== "done").length,
        total: practice.tasks.length,
      },
    ],
    [board.rail, practice.tasks, roadmapOnly, roadmapSlug],
  );
  const railEntry = prefs.section
    ? (rail.find((entry) => entry.slug === prefs.section) ?? null)
    : null;
  const shareState = inPractice
    ? ({ kind: "hidden" } as const)
    : sectionShareState(railEntry, board.scopedTasks);
  const allOpen = board.rail.reduce((sum, entry) => sum + entry.open, 0);
  const fullProjects = board.rail.filter((entry) => capBadge(entry)?.tone === "full");
  const requests = requestsOf(board.scopedTasks);
  const searching = query.trim().length > 0 && hasTaskTools(prefs.view);
  // Before the first answer (or while the server is down) every count would read 0.
  const countsKnown = inPractice || board.loaded;
  // The label carries the count, so the menu never shows 0 before the board has loaded.
  const ownerOptions = board.ownerOptions.map((option) => ({
    ...option,
    label: ownerLensLabel(option, countsKnown),
  }));
  const onCheck = (id: string) => setChecked((current) => toggleChecked(current, id));
  const savedActive = activeSavedView(saved.views, prefs);
  const preset =
    prefs.view === "needs-you" || prefs.view === "review" || savedActive
      ? null
      : activePreset(prefs);
  // The Daily review reads local cards only, so shared-only cards are not counted here.
  const reviewTasks = board.allTasks.filter(
    (task) => task.status === "review" && task.origin !== "shared",
  );
  const changeView = (view: TasksView) => {
    patchPrefs(
      view === "roadmap"
        ? { view, focus: "all", section: prefs.section ?? "leonidas-code" }
        : // The Daily review covers the whole workspace, so it drops a project scope.
          view === "review"
          ? { view, focus: "all", section: null }
          : { view },
    );
    setSelectedId(null);
  };
  const clearFilters =
    activeFilterCount(prefs, query) > 0
      ? () => {
          setQuery("");
          patchPrefs(NO_FILTERS);
        }
      : null;
  const empty = {
    query: searching ? query.trim() : "",
    onClearFilters: clearFilters,
    inbox: prefs.focus === "inbox" ? { open: allOpen, onShowAll: () => selectFocus("all") } : null,
  };

  // A row move switches to the Manual sort and is one undo step. From another sort, the whole
  // group keeps the order on screen; from Manual, only the rows that need a rank get one.
  const moveRow: RowMove = (orderedIds, id, index) => {
    const before = { sort: prefs.sort, ranks: prefs.ranks };
    const next = {
      sort: "manual" as const,
      ranks:
        prefs.sort === "manual"
          ? moveRank(prefs.ranks, orderedIds, id, index)
          : rerank(prefs.ranks, movedOrder(orderedIds, id, index)),
    };
    patchPrefs(next);
    undo.record("Moved row", {
      undo: async () => (patchPrefs(before), true),
      redo: async () => (patchPrefs(next), true),
    });
  };
  // A width or order change is one undo step, so Ctrl+Z and the toast revert it.
  const changeLayout = (label: string, next: ColumnLayout) => {
    const view = prefs.view;
    const before = layoutFor(view);
    setLayout(view, next);
    undo.record(label, {
      undo: async () => (setLayout(view, before), true),
      redo: async () => (setLayout(view, next), true),
    });
  };
  const colorRules = prefs.colorOn ? prefs.colorRules : NO_COLOR_RULES;
  let body;
  if (board.isLoading && !inPractice) {
    body = <TaskSkeleton />;
  } else if (board.error !== null && board.allTasks.length === 0 && !inPractice) {
    body = (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Tasks could not be loaded</EmptyTitle>
          <EmptyDescription>{board.error}</EmptyDescription>
        </EmptyHeader>
        <Button variant="outline" onClick={board.refresh}>
          Try again
        </Button>
      </Empty>
    );
  } else if (prefs.view === "needs-you") {
    body = (
      <NeedsYouView
        requests={requests}
        now={board.now}
        actions={actions}
        selectedId={selectedId}
        onSelect={selectTask}
        onCreate={openCreate}
        canCreate={Boolean(board.environmentId) && canCreate && !inPractice}
      />
    );
  } else if (prefs.view === "review") {
    body = (
      <ReviewView
        environmentId={board.environmentId}
        workspaceId={scope.workspaceId}
        ready={scopeReady}
        member={board.member}
        revision={reviewRevision(board.allTasks)}
        actions={actions}
        projectNames={JSON.stringify(
          Object.fromEntries(board.projects.map((project) => [project.slug, project.name])),
        )}
        selectedId={selectedId}
        onOpen={openReviewTask}
        onChanged={refreshBoard}
        onShowAll={showAllOpen}
      />
    );
  } else if (prefs.view === "roadmap") {
    body = roadmap ? (
      <TaskRoadmapView
        key={`${board.environmentId}:${roadmap.projectSlug}`}
        plan={roadmap}
        tasks={board.allTasks}
        environmentId={board.environmentId}
        member={board.member}
        actions={actions}
        onSelect={selectTask}
        onRefresh={board.refresh}
      />
    ) : (
      <RoadmapEmpty name={railEntry?.name ?? roadmapSlug} slug={roadmapSlug} />
    );
  } else if (prefs.view === "dashboard") {
    body = (
      <TaskDashboardView
        dashboard={board.dashboard}
        tasks={board.scopedTasks}
        context={context}
        actions={actions}
        onSelect={selectTask}
        onOpenSection={selectSection}
        onCreate={openCreate}
        onOpenList={openList}
      />
    );
  } else if (prefs.view === "board") {
    body = (
      <TaskKanbanView
        colorRules={colorRules}
        tasks={board.visibleTasks}
        sections={board.sections}
        groupBy={prefs.boardGroupBy}
        overrides={groupFold}
        onOverridesChange={setGroupFold}
        folded={prefs.boardFolded}
        onFoldedChange={(boardFolded) => patchPrefs({ boardFolded })}
        columns={tableColumns}
        manual={prefs.sort === "manual"}
        onMoveRow={moveRow}
        onAdd={board.environmentId && canCreate && !inPractice ? openDraft : null}
        context={context}
        actions={actions}
        selectedId={selectedId}
        onSelect={selectTask}
        empty={empty}
      />
    );
  } else if (prefs.view === "calendar") {
    body = (
      <TaskCalendar
        tasks={board.visibleTasks}
        now={board.now}
        actions={actions}
        selectedId={selectedId}
        onSelect={selectTask}
        empty={empty}
      />
    );
  } else if (prefs.view === "list") {
    body = (
      <TaskListView
        colorRules={colorRules}
        tasks={board.visibleTasks}
        sections={board.sections}
        manual={prefs.sort === "manual"}
        onMoveRow={moveRow}
        // Search hits show as one flat list so none hide inside a folded group.
        groupBy={prefs.groupBy === "state" && query.trim() ? "none" : prefs.groupBy}
        overrides={groupFold}
        onOverridesChange={setGroupFold}
        context={context}
        actions={actions}
        selectedId={selectedId}
        onSelect={selectTask}
        empty={empty}
        checked={checked}
        onCheck={onCheck}
      />
    );
  } else {
    body = (
      <TaskDataGrid
        colorRules={colorRules}
        onAdd={board.environmentId && canCreate && !inPractice ? openCreate : null}
        tasks={board.visibleTasks}
        sections={board.sections}
        groupBy={prefs.groupBy === "state" && query.trim() ? "none" : prefs.groupBy}
        overrides={groupFold}
        onOverridesChange={setGroupFold}
        columns={tableColumns}
        layout={withColumns(layoutFor(prefs.view), tableColumns)}
        customLabels={customLabels}
        onEditProperty={propertyContext.canEdit ? editProperty : null}
        onLayoutChange={changeLayout}
        sort={prefs.sort}
        onSort={sortBy}
        onMoveRow={moveRow}
        context={context}
        actions={actions}
        selectedId={selectedId}
        onSelect={selectTask}
        empty={empty}
        checked={checked}
        onCheck={onCheck}
      />
    );
  }

  const showTools = hasTaskTools(prefs.view);
  const scopePicker = (
    <TaskScopePicker
      entries={rail}
      selectedSlug={prefs.section}
      focus={prefs.focus}
      hidden={hidden}
      onHide={setHidden}
      onSelect={selectSection}
      onFocus={selectFocus}
    />
  );
  const narrow = areaWidth > 0 && areaWidth < 576;
  // The phone shell pins New chat over this header's right end, on top of New task. The drawer has New chat.
  useClaimShellCorner(useViewportWidth() < DRAWER_BELOW_WIDTH);
  const filterProjects = board.rail.map((entry) => ({
    slug: entry.slug,
    name: entry.name,
    open: entry.open,
  }));
  const tableLike = prefs.view === "table" || prefs.view === "list";
  // "Open as full page" is for this task only. The saved mode comes back when it closes.
  const openIn = fullPage ? "full" : openModeFor(prefs, prefs.view);
  // Previous and next follow the rows on screen: grouped, with folded groups skipped.
  const shownIds = tableLike
    ? visibleTaskIds(
        buildListGroups({
          tasks: board.visibleTasks,
          sections: board.sections,
          groupBy: prefs.groupBy === "state" && query.trim() ? "none" : prefs.groupBy,
          team: context.team,
          now: context.now,
          manual: prefs.sort === "manual",
        }),
        groupFold,
      )
    : prefs.view === "review"
      ? // The same order as the Needs your eyes list.
        keepReview(null, { needsEyes: reviewTasks, closedByProof: [] }).needsEyes.map(
          (task) => task.id,
        )
      : board.visibleTasks.map((task) => task.id);
  const step = (direction: -1 | 1) => {
    const id = selectedId ? adjacentTaskId(shownIds, selectedId, direction) : null;
    if (id) setSelectedId(id);
  };
  const peekLayout = {
    sheet: peekMode === "sheet",
    fullPage: openIn === "full",
    openIn: openModeFor(prefs, prefs.view),
    onOpenInChange: (mode: OpenMode) => {
      patchPrefs({ openIn: withOpenMode(prefs, prefs.view, mode).openIn });
      setFullPage(false);
    },
    onToggleFullPage: () => {
      // A view that always opens full has no other mode to go back to but the side peek.
      if (openModeFor(prefs, prefs.view) === "full") {
        patchPrefs({ openIn: withOpenMode(prefs, prefs.view, "side").openIn });
      } else setFullPage((current) => !current);
    },
    onPrevious: selectedId && adjacentTaskId(shownIds, selectedId, -1) ? () => step(-1) : null,
    onNext: selectedId && adjacentTaskId(shownIds, selectedId, 1) ? () => step(1) : null,
  };

  // Wide outer edges, as a database page has. An open card needs the room, so they close then.
  const gutter =
    selectedTask || draft || prefs.view === "dashboard"
      ? undefined
      : "@2xl/tasks:px-6 @5xl/tasks:px-10 @6xl/tasks:px-16";
  const newTaskButton = (
    <Button
      aria-label="New task"
      size={narrow ? "icon-lg" : "sm"}
      onClick={openCreate}
      disabled={!board.environmentId || !canCreate || inPractice}
    >
      <PlusIcon aria-hidden />
      {narrow ? null : "New"}
    </Button>
  );

  return (
    <TaskPresenceProvider tasks={board.allTasks}>
      <PropertyForm
        target={propertyForm}
        byProject={byProject}
        projects={board.projects}
        countValues={propertyContext.countValues}
        onSave={propertyContext.save}
        onClose={() => setPropertyForm(null)}
      />
      <SidebarInset
        data-tasks-surface
        // Breakpoints follow the pane, not the window: in the split the pane is half the width.
        className="@container/tasks isolate h-full min-h-0 overflow-hidden overscroll-y-none"
      >
        <WindowHeader
          title="Tasks"
          icon={<ListChecksIcon />}
          className={cn("pt-5", gutter)}
          inlineActions
          actions={
            <>
              {showTools ? (
                <TaskSearchField
                  query={query}
                  onQueryChange={setQuery}
                  className="hidden w-56 @xl/tasks:flex"
                />
              ) : null}
              {/* The project is a filter and a column. The scope picker stays only where a project
              still scopes the page: the Roadmap, or a section opened from the Dashboard. */}
              {prefs.view === "roadmap" || prefs.section ? (
                <div className="min-w-0 max-w-48 shrink">{scopePicker}</div>
              ) : null}
              {/* One short pill in the header: the caps arrive late, and a new row pushed the board
              down. The popover holds the long text. */}
              {inPractice ? null : (
                <TaskCapPill
                  full={fullProjects}
                  environmentId={board.environmentId}
                  onSaved={board.refresh}
                />
              )}
              {showTools ? (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Search tasks"
                  className="ml-auto size-10 @xl/tasks:hidden"
                  onClick={() => setSearchOpen((open) => !open)}
                >
                  <SearchIcon aria-hidden />
                </Button>
              ) : null}
              <div className="hidden @xl/tasks:block">
                <TaskShortcutMap
                  open={shortcutMapOpen}
                  onOpenChange={setShortcutMapOpen}
                  enabled={shortcutsOn}
                  onEnabledChange={setShortcutsOn}
                />
              </div>
              {narrow ? newTaskButton : null}
            </>
          }
        />

        <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", gutter)}>
          <div className="flex min-w-0 shrink-0 items-center gap-1 border-b border-border">
            <TabScroller watch={`${preset}:${savedActive?.id}:${prefs.view}`}>
              <TaskPresetTabs
                active={preset}
                counts={countsKnown ? board.presetCounts : null}
                onPick={pickPreset}
                review={{
                  count: countsKnown ? reviewTasks.length : null,
                  active: prefs.view === "review",
                  onOpen: () => changeView("review"),
                }}
                needsYou={{
                  count: requests.length,
                  active: prefs.view === "needs-you",
                  onOpen: () => changeView("needs-you"),
                }}
              />
              {saved.enabled && board.aiosRoot && !inPractice ? (
                <SavedViewTabs
                  views={saved.views}
                  activeId={savedActive?.id ?? null}
                  onPick={(view) => {
                    setQuery("");
                    setPrefs({ ...savedViewPrefs(view), ranks: prefs.ranks });
                    setSelectedId(null);
                  }}
                  onRemove={(view) => saved.remove(view.id)}
                  onSave={(name) => saved.save(name, prefs)}
                />
              ) : null}
            </TabScroller>
            <span className="@max-xl/tasks:hidden">
              <SyncStatus
                state={shareState}
                canSync={Boolean(railEntry?.projectId)}
                busy={isSharingSection}
                onSync={() => {
                  if (railEntry?.projectId) shareSection(railEntry.projectId);
                }}
              />
            </span>
            <TaskControls
              prefs={prefs}
              query={query}
              onPrefsChange={patchPrefs}
              showTools={showTools}
              showGroupBy={tableLike || prefs.view === "board"}
              onFoldAll={(open) => setGroupFold({ [ALL_GROUPS]: open })}
              showClosedToggle={tableLike}
              projects={filterProjects}
              owners={ownerOptions}
              columns={prefs.view === "table" || prefs.view === "board" ? columns : null}
              onColumnsChange={setColumns}
              customColumns={custom.map((column) => ({
                ...column,
                shown: !properties.hidden.includes(column.id),
              }))}
              onCustomColumn={(key, show) => properties.setHidden(key, !show)}
              onAddProperty={
                propertyContext.canEdit
                  ? () => editProperty(null, document.querySelector("[data-add-property]"))
                  : null
              }
              view={prefs.view}
              onViewChange={changeView}
              onRefresh={board.refresh}
              onHelp={openShortcutMap}
              narrow={narrow}
            />
            {narrow ? null : newTaskButton}
          </div>
          {showTools && (searchOpen || query) ? (
            <div className="flex shrink-0 items-center border-b border-border px-3 py-1.5 @xl/tasks:hidden">
              <TaskSearchField query={query} onQueryChange={setQuery} className="w-full" />
            </div>
          ) : null}
          {showTools ? (
            <TaskFilterChips
              prefs={prefs}
              onPrefsChange={patchPrefs}
              projects={filterProjects}
              owners={ownerOptions}
              shown={board.visibleTasks.length}
              total={
                prefs.includeClosed
                  ? board.scopedTasks.length
                  : board.scopedTasks.filter(isOpen).length
              }
            />
          ) : null}
          {activeWorkspace ? null : (
            <AiosConfirmCard environmentId={board.environmentId} onConfirmed={board.refresh} />
          )}
          <TaskConflictBanner tasks={board.allTasks} actions={actions} />
          <TaskOfflineBanner actions={actions} />
          {inPractice ? (
            <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                Practice project: sample tasks to try things on. Nothing here touches your real
                tasks, GitHub or AI.
              </span>
              <Button size="sm" variant="outline" onClick={practice.reset}>
                Reset
              </Button>
            </div>
          ) : null}
          {board.sharedError ? (
            <p
              role="status"
              className="border-b border-border px-3 py-2 text-xs text-warning-foreground"
            >
              The shared board could not be read, so only the tasks on this computer show.
            </p>
          ) : null}

          <div ref={areaRef} className="relative flex min-h-0 min-w-0 flex-1">
            <div
              className={
                (selectedTask || draft) && openIn === "full" && peekMode !== "sheet"
                  ? "hidden"
                  : "relative isolate flex min-h-0 min-w-0 flex-1 flex-col"
              }
            >
              <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
                {prefs.view === "dashboard" ? (
                  <WorkspacePageContainer width="wide">{body}</WorkspacePageContainer>
                ) : (
                  body
                )}
              </div>
              {(prefs.view === "table" || prefs.view === "list") && !inPractice ? (
                <TaskBulkBar
                  environmentId={board.environmentId}
                  member={board.member}
                  checked={checked}
                  entries={rail}
                  team={board.team}
                  now={board.now}
                  onClear={() => setChecked(new Set())}
                  onChanged={board.refresh}
                  undo={undo}
                />
              ) : null}
              {inPractice ? null : <TaskUndoToast undo={undo} />}
            </div>

            {selectedTask || draft ? (
              <TaskPeek
                mode={peekMode}
                openIn={openIn}
                onClose={draft ? closeDraft : closeDetail}
                onStep={step}
              >
                {draft ? (
                  <TaskDraftPanel
                    draft={draft}
                    onChange={setDraft}
                    onClose={closeDraft}
                    discarding={discarding}
                    onKeepEditing={() => setDiscarding(false)}
                    onDiscard={dropDraft}
                    onCreated={() => {
                      board.refresh();
                      dropDraft();
                    }}
                    environmentId={board.environmentId}
                    member={board.member}
                    team={board.team}
                    projects={board.projects}
                    layout={peekLayout}
                  />
                ) : selectedTask ? (
                  prefs.view === "needs-you" && selectedTask.request ? (
                    <RequestPanel
                      key={selectedTask.id}
                      task={selectedTask}
                      now={board.now}
                      actions={actions}
                      onClose={closeDetail}
                    />
                  ) : (
                    <TaskDetailPanel
                      task={selectedTask}
                      context={context}
                      actions={actions}
                      onClose={closeDetail}
                      layout={peekLayout}
                    />
                  )
                ) : null}
              </TaskPeek>
            ) : null}
          </div>
        </div>

        <PracticeDryRunDialog
          dryRun={practice.dryRun}
          onClose={practice.closeDryRun}
          onFinish={practice.finishDryRun}
        />
      </SidebarInset>
    </TaskPresenceProvider>
  );
}
