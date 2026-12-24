import type { DraftId } from "~/composerDraftStore";
import { composerDraftHasUserContent, useComposerDraftStore } from "~/composerDraftStore";
import { resolveEnvironmentMachineKind, type ScopedProjectRef } from "@t3tools/contracts";
import { scopedProjectKey, scopeProjectRef } from "@t3tools/client-runtime/environment";
import { isScratchProject } from "@t3tools/client-runtime/state/projects";
import { FolderPlusIcon, MessageSquareIcon, PlusIcon } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { heroGreeting } from "./heroGreeting";

import { openCommandPalette } from "~/commandPaletteBus";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useScratchProject } from "~/hooks/useScratchProject";
import { useClientSettings } from "~/hooks/useSettings";
import { hasExplicitComposerModelSelection } from "~/lib/chatThreadActions";
import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "~/logicalProject";
import {
  buildSidebarProjectPickerEntries,
  buildSidebarProjectSnapshots,
  projectGroupsSpanEnvironments,
} from "~/sidebarProjectGrouping";
import { useProjects, useThreadShells } from "~/state/entities";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";
import { ProjectEnvironmentBadge } from "../ProjectEnvironmentBadge";
import { ProjectFavicon } from "../ProjectFavicon";
import { sortLogicalProjectsForSidebar } from "../Sidebar.logic";
import {
  Combobox,
  ComboboxCollection,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
  useComboboxFilter,
} from "../ui/combobox";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { InlineButton } from "../ui/button";
import { openNewAiosProject } from "../workspace/newAiosProjectStore";
import { useSnowTheme } from "../../hooks/useSnowTheme";
import { cn } from "../../lib/utils";
import { useAiosProjectRoot } from "../workspace/useAiosProjectRoot";
import { groupPickerEntriesByWorkspace } from "../workspace/projectPickerGroups";
import { AiosRootTip } from "./AiosRootTip";
import { DraftProjectName } from "./DraftProjectName";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";

const ADD_PROJECT_VALUE = "add-project";
// Picker value for "New project": makes a project folder from the AIOS template.
const NEW_PROJECT_VALUE = "new-aios-project";
// Picker value for the "No project" row: starts the chat in the scratch home.
const SCRATCH_VALUE = "no-project";

// Clear at the chin, solid from the eyes up; the radial part softens the sides.
const HELMET_MASK =
  "linear-gradient(to top,transparent 0%,rgb(0 0 0/.35) 18%,rgb(0 0 0/.8) 40%,#000 58%),radial-gradient(ellipse 62% 70% at 50% 42%,#000 45%,rgb(0 0 0/.55) 72%,transparent 100%)";
const HELMET_STYLE: CSSProperties = {
  maskImage: HELMET_MASK,
  WebkitMaskImage: HELMET_MASK,
  maskComposite: "intersect",
  WebkitMaskComposite: "source-in",
};
// Eased, many-stop falloff so the circle has no visible edge; every stop lands on 0 by the rim.
const HELMET_GLOW: CSSProperties = {
  background:
    "radial-gradient(closest-side,color-mix(in oklab,var(--primary) 22%,transparent),color-mix(in oklab,var(--primary) 16%,transparent) 15%,color-mix(in oklab,var(--primary) 10%,transparent) 30%,color-mix(in oklab,var(--primary) 5%,transparent) 48%,color-mix(in oklab,var(--primary) 2%,transparent) 65%,color-mix(in oklab,var(--primary) .6%,transparent) 82%,transparent)",
};

/**
 * Piles snow on the top edges of the greeting. The band is each letter minus the same letter
 * moved down, so it follows any text. `.snow-title` in index.css applies it.
 */
function SnowOnTextFilter() {
  return (
    <svg aria-hidden className="absolute size-0">
      <filter
        id="snow-on-text"
        x="-2%"
        y="-25%"
        width="104%"
        height="150%"
        colorInterpolationFilters="sRGB"
      >
        <feOffset in="SourceAlpha" dy="2.4" result="lowered" />
        <feComposite in="SourceAlpha" in2="lowered" operator="out" result="edge" />
        <feMorphology in="edge" operator="dilate" radius="0.5" result="thick" />
        <feTurbulence type="fractalNoise" baseFrequency="0.09 0.05" numOctaves="2" seed="4" />
        <feDisplacementMap in="thick" scale="2.4" xChannelSelector="R" yChannelSelector="G" />
        <feGaussianBlur stdDeviation="0.6" />
        <feComponentTransfer>
          <feFuncA type="linear" slope="3" intercept="-0.7" />
        </feComponentTransfer>
        <feOffset dy="-1.4" result="snow" />
        <feFlood style={{ floodColor: "var(--snow-shade)" }} />
        <feComposite in2="snow" operator="in" />
        <feOffset dy="0.9" result="shade" />
        <feFlood style={{ floodColor: "var(--snow-bright)" }} />
        <feComposite in2="snow" operator="in" result="bright" />
        <feMerge>
          <feMergeNode in="SourceGraphic" />
          <feMergeNode in="shade" />
          <feMergeNode in="bright" />
        </feMerge>
      </filter>
    </svg>
  );
}

/** The greeting sits this far above the composer. */
export const DRAFT_HERO_GREETING_GAP = "1.5rem";

interface PickerItem {
  readonly value: string;
  readonly label: string;
}

interface PickerGroup {
  readonly key: string;
  /** The workspace name; empty for the actions and for a single workspace. */
  readonly value: string;
  readonly items: readonly PickerItem[];
}

interface DraftHeroHeadlineProps {
  readonly draftId: DraftId | null;
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectTitle: string | null;
}

export function DraftHeroHeadline({
  draftId,
  activeProjectRef,
  activeProjectTitle,
}: DraftHeroHeadlineProps) {
  const allProjects = useProjects();
  const threads = useThreadShells();
  const { environments } = useEnvironments();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const projectGroupingSettings = useClientSettings(selectProjectGroupingSettings);
  const projectSortOrder = useClientSettings((settings) => settings.sidebarProjectSortOrder);
  const greetingName = useClientSettings((settings) => settings.greetingName);
  const setLogicalProjectDraftThreadId = useComposerDraftStore(
    (store) => store.setLogicalProjectDraftThreadId,
  );
  const getComposerDraft = useComposerDraftStore((store) => store.getComposerDraft);
  const applyStickyState = useComposerDraftStore((store) => store.applyStickyState);
  const setModelSelection = useComposerDraftStore((store) => store.setModelSelection);
  const openAddProject = () => openCommandPalette({ open: "add-project" });
  const { scratchEnvironmentId, scratchWorkspaceRootFor, openScratchProject } = useScratchProject();
  const openProjectDraft = useNewThreadHandler();
  const {
    root: aiosRoot,
    environmentId: aiosEnvironmentId,
    workspaces: aiosWorkspaces,
  } = useAiosProjectRoot();

  const environmentLabelById = new Map(
    environments.map((environment) => [environment.environmentId, environment.label] as const),
  );
  const projectGroups = sortLogicalProjectsForSidebar(
    buildSidebarProjectSnapshots({
      projects: allProjects,
      settings: projectGroupingSettings,
      primaryEnvironmentId,
      resolveEnvironmentLabel: (environmentId) => environmentLabelById.get(environmentId) ?? null,
    }),
    threads,
    projectSortOrder,
  );
  const showProjectEnvironments = projectGroupsSpanEnvironments(projectGroups);
  const environmentMachineById = new Map(
    environments.map(
      (environment) =>
        [
          environment.environmentId,
          resolveEnvironmentMachineKind(environment.serverConfig),
        ] as const,
    ),
  );
  const projectPickerEntries = buildSidebarProjectPickerEntries({
    groups: projectGroups,
    preferredProjectRef: activeProjectRef,
  });
  const projectEntryByKey = new Map(
    projectPickerEntries.map((entry) => [entry.group.projectKey, entry] as const),
  );
  const activeProjectGroup =
    activeProjectRef === null
      ? null
      : (projectGroups.find((group) =>
          group.memberProjectRefs.some(
            (projectRef) => scopedProjectKey(projectRef) === scopedProjectKey(activeProjectRef),
          ),
        ) ?? null);
  const activeProjectKey = activeProjectGroup?.projectKey ?? "";
  const activeProjectDisplayName = activeProjectGroup?.displayName ?? activeProjectTitle;
  const hasResolvedProject = activeProjectTitle !== null;
  const canChooseProject = projectPickerEntries.length > 0;
  const shouldShowProjectMenu = canChooseProject;
  const menuEntries = projectPickerEntries.filter(
    ({ targetProject }) =>
      !isScratchProject(targetProject, scratchWorkspaceRootFor(targetProject.environmentId)),
  );
  const activeProject =
    activeProjectRef === null
      ? null
      : (allProjects.find(
          (project) =>
            project.environmentId === activeProjectRef.environmentId &&
            project.id === activeProjectRef.projectId,
        ) ?? null);
  const scratchTargetEnvironmentId = scratchEnvironmentId(
    activeProjectRef?.environmentId ?? primaryEnvironmentId,
  );
  const scratchWorkspaceRoot = scratchWorkspaceRootFor(scratchTargetEnvironmentId);
  const isScratchDraft =
    activeProject !== null && isScratchProject(activeProject, scratchWorkspaceRoot);

  // {value, label} items let Base UI drive the combobox selection while the
  // popup search filters the same collection. The rows are grouped by workspace, so a project of
  // another workspace is listed under its workspace name. "Add project" is an action, not a
  // project, so it only trails the unfiltered list.
  const pickerGroups: readonly PickerGroup[] = [
    ...groupPickerEntriesByWorkspace(menuEntries, {
      workspaces: aiosWorkspaces,
      environmentId: aiosEnvironmentId,
      activeProjectId: activeProjectRef?.projectId,
    }).map((group) => ({
      key: group.key,
      value: group.label,
      items: group.entries.map(({ group: project }) => ({
        value: project.projectKey,
        label: project.displayName,
      })),
    })),
    {
      key: "actions",
      value: "",
      items: [
        ...(scratchWorkspaceRoot !== null && !isScratchDraft
          ? [{ value: SCRATCH_VALUE, label: "No project" }]
          : []),
        ...(aiosRoot !== null ? [{ value: NEW_PROJECT_VALUE, label: "New project" }] : []),
        { value: ADD_PROJECT_VALUE, label: "Add project" },
      ],
    },
  ];
  const pickerItems = pickerGroups.flatMap((group) => group.items);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const pickerFilter = useComboboxFilter();
  const pickerSearch = pickerQuery.trim();
  const filteredPickerGroups =
    pickerSearch.length === 0
      ? pickerGroups
      : pickerGroups
          .map((group) => ({
            ...group,
            items: group.items.filter(
              (item) =>
                item.value !== ADD_PROJECT_VALUE &&
                item.value !== NEW_PROJECT_VALUE &&
                item.value !== SCRATCH_VALUE &&
                pickerFilter.contains(item, pickerSearch, (candidate) => candidate.label),
            ),
          }))
          .filter((group) => group.items.length > 0);
  const selectedPickerItem = pickerItems.find((item) => item.value === activeProjectKey) ?? null;

  // The picker can change the draft's target while the no-project home is
  // still being opened; a stale continuation must not retarget it again.
  const latestTargetRef = useRef({ draftId, activeProjectKey, scratchTargetEnvironmentId });
  useEffect(() => {
    latestTargetRef.current = { draftId, activeProjectKey, scratchTargetEnvironmentId };
  }, [activeProjectKey, scratchTargetEnvironmentId, draftId]);
  // An empty draft instead opens the chosen project's own draft, like starting a new thread there:
  // moving it would replace that draft and strand whatever it holds, such as the browser tabs of
  // the no-project draft.
  const selectProject = (project: (typeof allProjects)[number], logicalProjectKey: string) => {
    if (!draftId) {
      return;
    }
    latestTargetRef.current = {
      draftId,
      activeProjectKey: logicalProjectKey,
      scratchTargetEnvironmentId: project.environmentId,
    };
    const currentDraft = getComposerDraft(draftId);
    if (!composerDraftHasUserContent(currentDraft)) {
      void openProjectDraft(scopeProjectRef(project.environmentId, project.id));
      return;
    }
    setLogicalProjectDraftThreadId(
      logicalProjectKey,
      scopeProjectRef(project.environmentId, project.id),
      draftId,
    );
    if (!hasExplicitComposerModelSelection(currentDraft)) {
      applyStickyState(draftId);
      const environmentSettings = environments.find(
        (environment) => environment.environmentId === project.environmentId,
      )?.serverConfig?.settings;
      const defaultModelSelection = environmentSettings
        ? resolveProjectSettings(environmentSettings, project.id, project).settings
            .defaultModelSelection
        : project.defaultModelSelection;
      if (defaultModelSelection) {
        setModelSelection(draftId, defaultModelSelection, {
          replaceOptions: true,
        });
      }
    }
  };
  const startScratch = async (): Promise<boolean> => {
    if (scratchTargetEnvironmentId === null || isScratchDraft) {
      return false;
    }
    const requested = { draftId, activeProjectKey, scratchTargetEnvironmentId };
    const project = await openScratchProject(scratchTargetEnvironmentId);
    const latest = latestTargetRef.current;
    if (
      !project ||
      latest.draftId !== requested.draftId ||
      latest.activeProjectKey !== requested.activeProjectKey ||
      latest.scratchTargetEnvironmentId !== requested.scratchTargetEnvironmentId
    ) {
      return false;
    }
    selectProject(project, deriveLogicalProjectKeyFromSettings(project, projectGroupingSettings));
    return true;
  };

  const projectSelector = shouldShowProjectMenu ? (
    <Combobox
      items={pickerGroups}
      filteredItems={filteredPickerGroups}
      autoHighlight
      itemToStringLabel={(item) => item.label}
      isItemEqualToValue={(a, b) => a.value === b.value}
      open={pickerOpen}
      onOpenChange={(open) => {
        setPickerOpen(open);
        setPickerQuery("");
      }}
      value={selectedPickerItem}
      onValueChange={(item) => {
        if (!item) return;
        setPickerOpen(false);
        if (item.value === ADD_PROJECT_VALUE) {
          openAddProject();
          return;
        }
        if (item.value === NEW_PROJECT_VALUE) {
          openNewAiosProject();
          return;
        }
        if (item.value === SCRATCH_VALUE) {
          void startScratch();
          return;
        }
        const entry = projectEntryByKey.get(item.value);
        if (!entry || item.value === activeProjectKey) {
          return;
        }
        selectProject(entry.targetProject, entry.group.projectKey);
      }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <ComboboxTrigger
              render={<InlineButton tone="picker" />}
              aria-label={
                isScratchDraft ? "No project" : (activeProjectDisplayName ?? "Choose a project")
              }
              data-draft-project-trigger=""
              className="pointer-events-auto min-w-0 max-w-full align-baseline"
            />
          }
        >
          <DraftProjectName
            value={isScratchDraft ? "No project" : (activeProjectDisplayName ?? "Choose a project")}
            singleLine
          />
        </TooltipTrigger>
        {activeProjectDisplayName && !isScratchDraft ? (
          <TooltipPopup side="top">
            {activeProjectDisplayName}
            <AiosRootTip projectRoot={activeProject?.workspaceRoot ?? null} />
          </TooltipPopup>
        ) : null}
      </Tooltip>
      <ComboboxPopup align="center" className="w-72 overflow-hidden">
        <ComboboxSearchInput
          aria-label="Search projects"
          placeholder="Search projects..."
          value={pickerQuery}
          onChange={(event) => setPickerQuery(event.target.value)}
        />
        <ComboboxEmpty>No project matches. Change your words and try again.</ComboboxEmpty>
        <ComboboxList>
          {(group: PickerGroup) => (
            <div
              key={group.key}
              className={group.key === "actions" ? "mt-1 border-border border-t pt-1" : undefined}
            >
              <ComboboxGroup items={group.items}>
                {group.value ? <ComboboxGroupLabel>{group.value}</ComboboxGroupLabel> : null}
                <ComboboxCollection>
                  {(item: PickerItem) => {
                    const entry = projectEntryByKey.get(item.value);
                    return (
                      <ComboboxItem key={item.value} hideIndicator value={item}>
                        {item.value === ADD_PROJECT_VALUE ? (
                          <FolderPlusIcon className="size-4 shrink-0" />
                        ) : item.value === NEW_PROJECT_VALUE ? (
                          <PlusIcon className="size-4 shrink-0" />
                        ) : item.value === SCRATCH_VALUE ? (
                          <MessageSquareIcon className="size-4 shrink-0" />
                        ) : entry ? (
                          <ProjectFavicon project={entry.group} className="size-4 shrink-0" />
                        ) : null}
                        <Tooltip>
                          <TooltipTrigger render={<span className="min-w-0 flex-1 text-sm" />}>
                            <DraftProjectName value={item.label} />
                          </TooltipTrigger>
                          <TooltipPopup side="top">{item.label}</TooltipPopup>
                        </Tooltip>
                        {entry && showProjectEnvironments ? (
                          <ProjectEnvironmentBadge
                            group={entry.group}
                            primaryEnvironmentId={primaryEnvironmentId}
                            machineByEnvironmentId={environmentMachineById}
                          />
                        ) : null}
                      </ComboboxItem>
                    );
                  }}
                </ComboboxCollection>
              </ComboboxGroup>
            </div>
          )}
        </ComboboxList>
      </ComboboxPopup>
    </Combobox>
  ) : (
    <button
      type="button"
      onClick={openAddProject}
      className="pointer-events-auto inline min-w-0 max-w-full cursor-pointer border-muted-foreground/35 border-b border-dotted text-muted-foreground/60 transition-colors hover:border-muted-foreground/60 hover:text-muted-foreground/80 focus-visible:rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <DraftProjectName value={activeProjectTitle ?? "Add a project"} singleLine />
    </button>
  );

  // The question line holds the project picker, so its accessible name is set
  // as a whole sentence; the picker's widget state must not bleed into it.
  const snow = useSnowTheme();
  const greeting = heroGreeting(new Date(), greetingName);
  const questionLabel = isScratchDraft
    ? "What should we work on?"
    : hasResolvedProject
      ? `${greeting.lead} ${activeProjectDisplayName}?`
      : canChooseProject
        ? `${activeProjectDisplayName ?? "Choose a project"} to start`
        : "Add a project to start";

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
      <span aria-hidden className="relative mb-2 size-[150px]">
        <span className="pointer-events-none absolute -inset-32 rounded-full" style={HELMET_GLOW} />
        <img
          src="/brand/helmet-cutout-red-320.png"
          alt=""
          width={150}
          height={150}
          className="relative size-[150px] opacity-60 mix-blend-screen"
          style={HELMET_STYLE}
        />
        {snow ? (
          // Same width as the helmet, with 15 px of headroom for the snow on the crest.
          <img
            src="/snow/helmet.webp"
            alt=""
            width={150}
            height={165}
            className="absolute -top-[15px] left-0 h-[165px] w-[150px] max-w-none"
          />
        ) : null}
      </span>
      {snow ? <SnowOnTextFilter /> : null}
      <h1
        className={cn(
          "w-full text-center font-normal text-3xl text-foreground tracking-tight sm:text-4xl",
          snow && "snow-title",
        )}
      >
        {greeting.title}
      </h1>
      <h2
        aria-label={questionLabel}
        className="mt-2 w-full text-center font-normal text-lg text-muted-foreground tracking-tight"
      >
        {isScratchDraft ? (
          <>What should we work on?</>
        ) : hasResolvedProject ? (
          <>
            {greeting.lead} {projectSelector}?
          </>
        ) : canChooseProject ? (
          <>{projectSelector} to start</>
        ) : (
          <>Add a project to start</>
        )}
      </h2>
      {/* Without a project, the picker moves here to choose one. */}
      {isScratchDraft ? (
        <p className="mt-2 flex h-6 items-center text-sm">{projectSelector}</p>
      ) : null}
    </div>
  );
}
