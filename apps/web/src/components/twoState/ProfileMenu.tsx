import { Link } from "@tanstack/react-router";
import {
  ChevronsUpDownIcon,
  CircleHelpIcon,
  GaugeIcon,
  MessageSquareIcon,
  SettingsIcon,
} from "lucide-react";
import { useState } from "react";

import { FEEDBACK_ENABLED } from "~/components/feedback/feedbackRelay";
import { openFeedback } from "~/components/feedback/feedbackStore";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useWorkspacePictures, WorkspacePicture } from "~/components/workspace/WorkspacePicture";
import { WORKSPACE_MENU_ROW, WorkspaceMenu } from "~/components/workspace/WorkspaceSwitcher";
import { cn } from "~/lib/utils";
import { openHelp } from "~/teach/HelpButton";

const ICON = "size-4 shrink-0 text-muted-foreground";

/** The bottom of the main column: the workspaces, Settings, Usage, Help and feedback. */
export function ProfileMenu({ onLeave }: { readonly onLeave?: (() => void) | undefined }) {
  const { active } = useActiveAiosWorkspace();
  const { pictures } = useWorkspacePictures();
  const [open, setOpen] = useState(false);
  const name = active?.name ?? "Leonidas";
  const leave = () => {
    setOpen(false);
    onLeave?.();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-profile-menu=""
            aria-label={`${name}. Workspaces, settings and help`}
            className="flex h-10 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-row-hover focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none max-sm:h-11 pointer-coarse:h-11 [-webkit-app-region:no-drag]"
          />
        }
      >
        <WorkspacePicture
          workspaceId={active?.id}
          name={name}
          pictures={pictures}
          className="size-6 text-2xs"
        />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <ChevronsUpDownIcon aria-hidden className={ICON} />
      </PopoverTrigger>
      <PopoverPopup side="top" align="start" width="sm" padding="compact">
        <WorkspaceMenu
          needsYou={null}
          onDone={leave}
          links={
            <>
              <Link to="/settings" className={WORKSPACE_MENU_ROW} onClick={leave}>
                <SettingsIcon aria-hidden className={ICON} />
                Settings
              </Link>
              <Link to="/usage" className={WORKSPACE_MENU_ROW} onClick={leave}>
                <GaugeIcon aria-hidden className={ICON} />
                Usage
              </Link>
              <span aria-hidden className="my-1 h-px bg-border" />
              <button
                type="button"
                className={cn(WORKSPACE_MENU_ROW, "cursor-pointer")}
                onClick={() => {
                  leave();
                  openHelp();
                }}
              >
                <CircleHelpIcon aria-hidden className={ICON} />
                Help
              </button>
              {FEEDBACK_ENABLED ? (
                <button
                  type="button"
                  className={cn(WORKSPACE_MENU_ROW, "cursor-pointer")}
                  onClick={() => {
                    leave();
                    openFeedback({ source: "sidebar" });
                  }}
                >
                  <MessageSquareIcon aria-hidden className={ICON} />
                  Send feedback
                </button>
              ) : null}
            </>
          }
        />
      </PopoverPopup>
    </Popover>
  );
}
