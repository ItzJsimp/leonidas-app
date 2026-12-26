import { lazy, Suspense, useState } from "react";

import ThreadSidebar from "~/components/Sidebar";
import { SidebarUpdatePill } from "~/components/sidebar/SidebarUpdatePill";
import { Sidebar, SidebarMenu } from "~/components/ui/sidebar";
import { isElectron } from "~/env";
import { cn, isMacPlatform } from "~/lib/utils";

import { NeedsYouAnnouncer } from "./AppRail";
import { ColumnTop, ShowColumnButton } from "./ColumnTop";
import { ProfileMenu } from "./ProfileMenu";
import { RailResizer } from "./RailResizer";
import { COLUMN_DEFAULT_WIDTH } from "./shellLayout";
import { useTwoStateStore } from "./twoStateStore";
import { useTwoStateCounts } from "./useTwoStateData";

const GuidanceCoach = lazy(() =>
  import("~/components/onboarding/GuidanceCoach").then((module) => ({
    default: module.GuidanceCoach,
  })),
);

/**
 * The one left column of the window while projects come first (Doop `QiHL6OYY48`): the tabs, the
 * projects, the chats and the profile menu. It takes the place of the rail and of the chat list.
 */
export function MainColumn({
  onLeave,
}: {
  /** Set in the phone menu. */ readonly onLeave?: () => void;
}) {
  const phone = onLeave !== undefined;
  const saved = useTwoStateStore((state) => state.columnWidth);
  const setSaved = useTwoStateStore((state) => state.setColumnWidth);
  // The width while the edge is being dragged. The saved width changes once, on release.
  const [draft, setDraft] = useState<number | null>(null);
  const width = draft ?? saved;
  const { needsYou } = useTwoStateCounts();
  const hidden = useTwoStateStore((state) => state.columnHidden) && !phone;
  const column = (
    <div
      style={phone ? undefined : { width, minWidth: width }}
      className={cn(
        "relative flex h-full shrink-0",
        phone && "w-full",
        // Still mounted: it owns the chat shortcuts and keeps its scroll place.
        hidden && "hidden",
        isElectron && "drag-region",
      )}
    >
      <Sidebar collapsible="none" role="navigation" aria-label="Main" className="w-full">
        {/* Room for the phone menu's close button, or for the macOS window buttons. */}
        {phone ? (
          <div className="h-11 shrink-0" />
        ) : isElectron && isMacPlatform(navigator.platform) ? (
          <div className="h-10 shrink-0" />
        ) : null}
        {phone ? null : <ColumnTop />}
        <ThreadSidebar column={phone ? "phone" : "window"} onLeave={onLeave} />
        {phone ? null : (
          <Suspense fallback={null}>
            <GuidanceCoach />
          </Suspense>
        )}
        <div className="flex flex-col gap-0.5 px-2 pb-2">
          <SidebarMenu className="items-start empty:hidden">
            <SidebarUpdatePill className="ml-0" expanded />
          </SidebarMenu>
          <ProfileMenu onLeave={onLeave} />
        </div>
      </Sidebar>
      {phone ? null : (
        <RailResizer
          width={width}
          defaultWidth={COLUMN_DEFAULT_WIDTH}
          onDrag={setDraft}
          onChange={(next) => {
            setSaved(next);
            setDraft(null);
          }}
        />
      )}
    </div>
  );
  return (
    <>
      {/* Outside the column, so it also speaks while the column is hidden. */}
      <NeedsYouAnnouncer count={needsYou} />
      {hidden ? <ShowColumnButton /> : null}
      {column}
    </>
  );
}
