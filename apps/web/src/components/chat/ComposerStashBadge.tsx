import { BookmarkIcon } from "lucide-react";
import { memo } from "react";

import { cn } from "~/lib/utils";
import { ComposerBanner } from "./ComposerBanner";
import { TrayChip } from "./ComposerBannerStack";

export const ComposerStashBadge = memo(function ComposerStashBadge(props: {
  count: number;
  menuOpen: boolean;
  pulseKey: number;
  pulsing: boolean;
  onToggleMenu: () => void;
}) {
  if (props.count === 0) return null;
  const count = (
    <ComposerBanner.Count
      key={props.pulseKey}
      className={cn(
        props.pulsing
          ? "text-primary transition-[opacity,translate] duration-180 ease-out starting:translate-y-0.5 starting:opacity-0 motion-reduce:transition-none"
          : "text-muted-foreground",
      )}
    >
      {props.count}
    </ComposerBanner.Count>
  );

  return (
    <TrayChip
      data-prompt-stash-badge="true"
      aria-label={`Saved drafts: ${props.count}. Open saved drafts.`}
      aria-expanded={props.menuOpen}
      className={cn(
        props.menuOpen && "pointer-events-none",
        (props.menuOpen || props.pulsing) && "text-foreground",
      )}
      onPointerDown={(event) => event.preventDefault()}
      onClick={props.onToggleMenu}
    >
      <BookmarkIcon />
      Saved drafts
      {count}
    </TrayChip>
  );
});
