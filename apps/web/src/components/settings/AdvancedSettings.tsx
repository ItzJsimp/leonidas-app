import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useState } from "react";

import { cn } from "~/lib/utils";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { useSettingsSearchTargetId } from "./settingsLayout";
import type { SettingsSearchItemId } from "./settingsSearch";

/** The folded last part of a settings section, for rows most people never change. */
export function AdvancedSettings({
  ids = [],
  children,
}: {
  /** The rows inside. A link or search result for one of them opens the fold. */
  readonly ids?: readonly SettingsSearchItemId[];
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const targetId = useSettingsSearchTargetId();
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (targetId !== openedFor) {
    setOpenedFor(targetId);
    if (ids.some((id) => id === targetId)) setOpen(true);
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-left text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-4">
        Advanced settings
        <ChevronRightIcon
          aria-hidden
          className={cn(
            "size-4 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="settings-rows">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
