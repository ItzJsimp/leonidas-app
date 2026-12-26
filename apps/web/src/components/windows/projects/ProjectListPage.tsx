import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { effectiveSnoozed } from "@t3tools/client-runtime/state/thread-settled";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ChevronRightIcon, PlusIcon, SearchIcon, SettingsIcon } from "lucide-react";
import { useState } from "react";

import { ProjectFavicon } from "~/components/ProjectFavicon";
import { LISTED_DOT } from "~/components/sidebar/ProjectList";
import {
  buildProjectList,
  projectHome,
  type ListedProject,
} from "~/components/sidebar/projectList.logic";
import { changedLabel } from "~/components/twoState/areaRows";
import { useDetachedTab } from "~/components/twoState/detachedTab";
import { RailWindow, useLoadingTooLong, WindowError } from "~/components/twoState/RailWindow";
import { Button } from "~/components/ui/button";
import { Empty, EmptyContent, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Skeleton } from "~/components/ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { openNewAiosProject } from "~/components/workspace/newAiosProjectStore";
import { useNewThreadHandler } from "~/hooks/useHandleNewThread";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useServerConfigs } from "~/state/entities";
import { allReachableShellsLiveAtom } from "~/state/shell";

import { projectPageRows, type ProjectPageRow } from "./projects.logic";
import { useProjectGroups } from "./useProjectGroups";

/** Longer lists get a search field, and the rest waits behind "Show more". */
const ROWS_SHOWN = 20;
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
const ROW =
  "grid min-h-14 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 px-2 py-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_6rem_auto]";

const NEW_PROJECT = (
  <Button size="xs" onClick={openNewAiosProject}>
    <PlusIcon aria-hidden />
    New project
  </Button>
);

type Row = ProjectPageRow<SidebarProjectSnapshot>;

function useProjectPageRows(query: string, now: number) {
  // A machine that is switched off must not hold back the projects of the others.
  const list = useProjectGroups(useAtomValue(allReachableShellsLiveAtom));
  const configs = useServerConfigs();
  if (list === null) return null;
  const { projects } = buildProjectList({
    ...list,
    projectChatOn: (id) => configs.get(id as never)?.settings.projectChatEnabled === true,
    isAway: (thread) =>
      thread.settledOverride === "settled" ||
      effectiveSnoozed(thread, { now: new Date(now).toISOString() }),
    now,
  });
  return { rows: projectPageRows(projects, query), count: projects.length };
}

/** The search text, kept in the address as `q`. A detached window has no address of its own. */
function useQuery() {
  const navigate = useNavigate();
  const detached = useDetachedTab() !== null;
  const search = useSearch({ strict: false }) as { readonly q?: unknown };
  const [query, setQuery] = useState(detached ? "" : String(search.q ?? ""));
  const change = (next: string) => {
    setQuery(next);
    if (detached) return;
    void navigate({
      to: ".",
      search: ((previous: Record<string, unknown>) => ({
        ...previous,
        q: next.trim() === "" ? undefined : next,
      })) as never,
      replace: true,
    });
  };
  return [query, change] as const;
}

function ProjectRow(props: {
  readonly row: Row;
  readonly now: number;
  readonly onOpen: (project: ListedProject<SidebarProjectSnapshot>) => void;
}) {
  const { project, at } = props.row;
  const { group, line } = project;
  return (
    <li className="flex items-center transition-colors hover:bg-accent/50 motion-reduce:transition-none">
      <button
        type="button"
        onClick={() => props.onOpen(project)}
        className={cn(ROW, "cursor-pointer rounded-md text-left", FOCUS)}
      >
        <ProjectFavicon project={group} className="row-span-2 size-6 sm:row-span-1" />
        <span
          className={cn(
            "truncate text-sm font-medium sm:row-span-1",
            line === null && "row-span-2",
          )}
        >
          {group.displayName}
        </span>
        {line === null ? null : (
          <span className="col-start-2 row-start-2 flex min-w-0 items-center gap-2 text-xs sm:col-start-3 sm:row-start-1 sm:text-sm">
            <span
              aria-hidden
              className={cn("size-[7px] shrink-0 rounded-full", LISTED_DOT[project.state])}
            />
            <span className="truncate">{line}</span>
          </span>
        )}
        <span className="col-start-3 row-span-2 row-start-1 text-right text-xs text-muted-foreground tabular-nums sm:col-start-4 sm:row-span-1">
          {at === null ? null : changedLabel(at, props.now)}
        </span>
        <ChevronRightIcon
          aria-hidden
          className="col-start-4 row-span-2 row-start-1 size-4 text-muted-foreground sm:col-start-5 sm:row-span-1"
        />
      </button>
      <Tooltip>
        <TooltipTrigger
          render={
            <Link
              to="/settings/projects"
              search={{ project: group.projectKey, machine: undefined } as never}
              aria-label={`Settings for ${group.displayName}`}
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground max-sm:size-11 pointer-coarse:size-11",
                FOCUS,
              )}
            />
          }
        >
          <SettingsIcon aria-hidden className="size-4" />
        </TooltipTrigger>
        <TooltipPopup side="left">Project settings</TooltipPopup>
      </Tooltip>
    </li>
  );
}

function LoadingRows() {
  if (useLoadingTooLong()) {
    return (
      <WindowError message="Your projects did not load." onRetry={() => window.location.reload()} />
    );
  }
  return (
    <div role="status" aria-label="Loading your projects" className="divide-y divide-border">
      {[0, 1, 2].map((key) => (
        <div key={key}>
          <div className={ROW}>
            <Skeleton className="size-6" shape="card" />
            <Skeleton className="h-4 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The Projects page while the Project chat switch is on: a row opens that project's chat. */
export function ProjectListPage() {
  const now = Date.parse(`${useNowMinute()}Z`);
  const [query, setQuery] = useQuery();
  const [all, setAll] = useState(false);
  const list = useProjectPageRows(query, now);
  const configs = useServerConfigs();
  const navigate = useNavigate();
  const newThread = useNewThreadHandler();
  const empty = list !== null && list.count === 0;

  const open = ({ group, projectChat }: ListedProject<SidebarProjectSnapshot>) => {
    if (projectChat !== null) {
      void navigate({
        to: "/$environmentId/$threadId",
        params: { environmentId: projectChat.environmentId, threadId: projectChat.id },
      });
      return;
    }
    // The first message in this new chat makes it the Project chat.
    const home = projectHome(group, configs);
    void newThread(scopeProjectRef(home.environmentId, home.id));
  };

  return (
    <RailWindow title="Projects" actions={empty ? null : NEW_PROJECT}>
      {list === null ? (
        <LoadingRows />
      ) : empty ? (
        <Empty className="h-full">
          <EmptyHeader>
            <EmptyTitle>No projects yet</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>{NEW_PROJECT}</EmptyContent>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {list.count > ROWS_SHOWN ? (
            <InputGroup className="sm:w-72">
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                aria-label="Find a project"
                placeholder="Find a project"
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
              />
            </InputGroup>
          ) : null}
          {list.rows.length === 0 ? (
            <p role="status" className="px-2 py-6 text-sm text-muted-foreground">
              No project has this name
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {(all ? list.rows : list.rows.slice(0, ROWS_SHOWN)).map((row) => (
                <ProjectRow key={row.project.group.projectKey} row={row} now={now} onOpen={open} />
              ))}
            </ul>
          )}
          {!all && list.rows.length > ROWS_SHOWN ? (
            <Button
              size="sm"
              variant="ghost"
              className="self-start max-sm:h-11 pointer-coarse:h-11"
              onClick={() => setAll(true)}
            >
              Show more
            </Button>
          ) : null}
        </div>
      )}
    </RailWindow>
  );
}
