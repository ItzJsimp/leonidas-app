import { ChevronDownIcon } from "lucide-react";

import { ComposerBanner } from "./ComposerBanner";
import { TrayChip } from "./ComposerBannerStack";

/**
 * Shown while an approval or a question waits for the user. The tray then holds that one
 * card, and this line says how many other rows wait behind it.
 */
export function ComposerTrayTakeover({
  hiddenCount,
  open,
  onToggle,
}: {
  readonly hiddenCount: number;
  readonly open: boolean;
  readonly onToggle: () => void;
}) {
  if (hiddenCount === 0) return null;
  return (
    <ComposerBanner.Attachment data-composer-tray-takeover="true">
      <div className="flex min-h-8 min-w-0 items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">Waiting for you</span>
        <TrayChip
          aria-expanded={open}
          aria-label={open ? "Hide the other rows" : `Show ${hiddenCount} other waiting rows`}
          onClick={onToggle}
        >
          {open ? "Hide others" : `${hiddenCount} waiting`}
          <ChevronDownIcon className={open ? "rotate-180" : undefined} />
        </TrayChip>
      </div>
    </ComposerBanner.Attachment>
  );
}
