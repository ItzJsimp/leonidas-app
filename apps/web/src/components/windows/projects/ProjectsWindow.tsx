import { Link, useNavigate } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { FolderKanbanIcon, FolderIcon, PlusIcon } from "lucide-react";
import { useEffect } from "react";

import { Button } from "~/components/ui/button";
import { Skeleton } from "~/components/ui/skeleton";
import { openCommandPalette } from "~/commandPaletteBus";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useNowMinute } from "~/hooks/useNowMinute";
import { openNewAiosProject } from "~/components/workspace/newAiosProjectStore";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useAiosProjectRoot } from "~/components/workspace/useAiosProjectRoot";

import { useServerConfigs } from "~/state/entities";
import { Starts } from "~/teach/Starts";

import { RailWindow } from "../../twoState/RailWindow";
import { ProjectListPage } from "./ProjectListPage";
import { activityLabel } from "./projects.logic";
import { useProjectRows } from "./useProjectRows";

const NEW_PROJECT_SHOWN_KEY = "t3code:projects-new-project-shown";
const addProject = () => openCommandPalette({ open: "add-project" });
const BUTTON_LINK =
  "inline-flex h-7 items-center rounded-md border border-border px-2 text-xs font-medium hover:bg-surface-raised focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:h-11 sm:h-6";

function ProjectActions() {
  const canMakeProject = useAiosProjectRoot().root !== null;
  const { scopeReady } = useActiveAiosWorkspace();
  // Until the workspace list loads, keep the button the last visit had, disabled. On a phone the
  // two buttons share the row, so a late "New project" would halve "Add a folder" under a finger.
  const [hadNewProject, setHadNewProject] = useLocalStorage(
    NEW_PROJECT_SHOWN_KEY,
    false,
    Schema.Boolean,
  );
  useEffect(() => {
    if (scopeReady) setHadNewProject(canMakeProject);
  }, [scopeReady, canMakeProject, setHadNewProject]);
  const showNewProject = scopeReady ? canMakeProject : hadNewProject;
  return (
    <>
      {showNewProject ? (
        <Button size="xs" disabled={!scopeReady} onClick={openNewAiosProject}>
          <PlusIcon aria-hidden />
          New project
        </Button>
      ) : null}
      <Button size="xs" variant="outline" onClick={addProject}>
        <FolderIcon aria-hidden />
        Add a folder
      </Button>
    </>
  );
}

/** Projects come first while a connected machine has the Project chat switch (Settings, Labs) on. */
export function ProjectsWindow() {
  const projectsFirst = [...useServerConfigs().values()].some(
    (config) => config.settings.projectChatEnabled,
  );
  return projectsFirst ? <ProjectListPage actions={<ProjectActions />} /> : <ProjectFolders />;
}

/** One row per project with its chats, its last activity and two actions. */
function ProjectFolders() {
  const { rows } = useProjectRows();
  const canMakeProject = useAiosProjectRoot().root !== null;
  const navigate = useNavigate();
  const now = Date.parse(`${useNowMinute()}Z`);
  return (
    <RailWindow title="Projects" actions={<ProjectActions />}>
      {rows === null ? (
        <div role="status" aria-label="Loading your projects" className="flex flex-col gap-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-16 w-full" shape="card" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="grid gap-4">
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-12 text-center">
            <FolderKanbanIcon aria-hidden className="size-6 text-muted-foreground" />
            <p className="text-sm font-medium">No projects yet</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              A project is a folder for one topic: its goal, rules and notes. A chat in it reads
              only that folder, so answers improve and cost less.
            </p>
            <div className="mt-1 flex gap-2">
              {canMakeProject ? (
                <Button size="sm" onClick={openNewAiosProject}>
                  <PlusIcon aria-hidden />
                  New project
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={addProject}>
                <FolderIcon aria-hidden />
                Add a folder
              </Button>
            </div>
          </div>
          <Starts page="projects" actions={{ "add-folder": addProject }} className="pb-16" />
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {rows.map((row) => (
            <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
              <FolderIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 basis-40">
                <span className="block truncate text-sm font-medium">{row.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {activityLabel(row.chats, row.lastActivity, now)}
                </span>
              </span>
              <span className="flex shrink-0 gap-2">
                <Button
                  size="xs"
                  variant="outline"
                  disabled={row.newest === null}
                  onClick={() => {
                    if (row.newest === null) return;
                    void navigate({
                      to: "/$environmentId/$threadId",
                      params: {
                        environmentId: row.newest.environmentId,
                        threadId: row.newest.id,
                      },
                    });
                  }}
                >
                  Open newest chat
                </Button>
                <Link
                  to="/settings/projects"
                  search={{ project: row.key, machine: undefined } as never}
                  className={BUTTON_LINK}
                >
                  Settings
                </Link>
              </span>
            </li>
          ))}
        </ul>
      )}
    </RailWindow>
  );
}
