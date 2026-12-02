import { LayoutDashboardIcon } from "lucide-react";
import type { ReactNode } from "react";

import { TeamLensProvider } from "~/components/team/TeamLensContext";
import { WorkspacePageHeader } from "~/components/WorkspacePageHeader";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { isElectron } from "~/env";

import { CommandCenterForward } from "./CommandCenterForward";
import { HomeCardsOutlet } from "./SlotOutlet";

const CC_CONTEXT = { forward: "cc" } as const;

/** The left pane while a chat is open: the Command Center as it looks when forward. */
export default function CommandCenterHomePane(): ReactNode {
  const { scope } = useActiveAiosWorkspace();
  return (
    <TeamLensProvider scopeKey={JSON.stringify(scope)}>
      <section aria-label="Command Center" className="flex min-h-0 flex-1 flex-col bg-background">
        {/* The same top bar as the full page, so the window drags from here too. */}
        <WorkspacePageHeader electron={isElectron} reserveNativeControls={false}>
          <LayoutDashboardIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <p className="truncate text-sm font-medium">Command Center</p>
        </WorkspacePageHeader>
        <div className="grid min-h-0 flex-1 gap-6 overflow-y-auto p-6">
          <CommandCenterForward />
          <HomeCardsOutlet context={CC_CONTEXT} />
        </div>
      </section>
    </TeamLensProvider>
  );
}
