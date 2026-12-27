import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRef, useState } from "react";

import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { ProjectFavicon } from "../ProjectFavicon";
import { Input } from "../ui/input";
import { Skeleton } from "../ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { type ListedProject, type ListedState } from "./projectList.logic";

const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none";
/** Few, so the chat list under them starts high in the column. */
const PROJECTS_SHOWN = 5;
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
export interface ProjectListActions {
  readonly activeThreadKey: string | null;
  /** Opens the Project chat, or starts it when the project has none yet. */
  readonly onOpenProject: (project: ListedProject<SidebarProjectSnapshot>) => void;
  readonly onProjectMenu: (
    group: SidebarProjectSnapshot,
    position: { x: number; y: number },
    startRename: () => void,
  ) => void;
  readonly onRenameProject: (group: SidebarProjectSnapshot, title: string) => void;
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

/** The projects at the top of the main column. The chat list sits under them. */
export function ProjectList(props: {
  readonly projects: ReadonlyArray<ListedProject<SidebarProjectSnapshot>>;
  /** Nothing has arrived yet, so nothing can be said about what the user has. */
  readonly loading: boolean;
  readonly actions: ProjectListActions;
}) {
  const { projects, actions } = props;
  const [allProjects, setAllProjects] = useState(false);
  if (props.loading && projects.length === 0) {
    return (
      <div role="status" aria-label="Loading your projects" className="px-2 pt-7">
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
    </div>
  );
}
