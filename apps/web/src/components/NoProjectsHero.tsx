import { MessageSquareDashedIcon, PlusIcon } from "lucide-react";

import { openCommandPalette } from "../commandPaletteBus";
import { isElectron } from "../env";
import { useScratchProject } from "../hooks/useScratchProject";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useProjectsFirst } from "./projectChat/useProjectChat";
import { Button } from "./ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "./ui/empty";
import { SidebarInset } from "./ui/sidebar";
import { openNewAiosProject } from "./workspace/newAiosProjectStore";
import { WorkspacePageHeader } from "./WorkspacePageHeader";

export function NoProjectsHero() {
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { scratchEnvironmentId, startScratchThread } = useScratchProject();
  const scratchTargetEnvironmentId = scratchEnvironmentId(primaryEnvironmentId);
  const projectsFirst = useProjectsFirst();

  return (
    <SidebarInset className="h-full min-h-0 overflow-hidden overscroll-y-none">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden bg-background">
        {/* The desktop window only moves where CSS opts in, so keep a titlebar strip. */}
        {isElectron ? <WorkspacePageHeader electron /> : null}
        <Empty size="hero" className="flex-1">
          <div className="w-full max-w-lg px-8 py-12">
            <EmptyHeader className="max-w-none">
              {projectsFirst ? (
                <img
                  src="/brand/helmet-cutout-red-320.png"
                  alt=""
                  className="mx-auto mb-3 size-24 object-contain opacity-60"
                />
              ) : null}
              <EmptyTitle>
                {projectsFirst ? "What do you want to make?" : "What should we work on?"}
              </EmptyTitle>
              {projectsFirst ? null : (
                <EmptyDescription>
                  {scratchTargetEnvironmentId === null
                    ? "Add a project to start your first chat."
                    : "Add a project, or start without one."}
                </EmptyDescription>
              )}
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Button
                  size="sm"
                  onClick={() =>
                    projectsFirst
                      ? openNewAiosProject()
                      : openCommandPalette({ open: "add-project" })
                  }
                >
                  <PlusIcon className="size-4" />
                  {projectsFirst ? "New project" : "Add project"}
                </Button>
                {scratchTargetEnvironmentId === null ? null : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void startScratchThread(scratchTargetEnvironmentId)}
                  >
                    <MessageSquareDashedIcon className="size-4" />
                    {projectsFirst ? "New chat" : "Start without a project"}
                  </Button>
                )}
              </div>
            </EmptyHeader>
          </div>
        </Empty>
      </div>
    </SidebarInset>
  );
}
