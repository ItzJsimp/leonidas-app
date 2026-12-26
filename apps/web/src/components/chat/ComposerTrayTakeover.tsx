import { ChevronDownIcon } from "lucide-react";

import { ComposerBanner } from "./ComposerBanner";
import { TrayChip } from "./ComposerBannerStack";

interface WaitingRows {
  readonly hiddenCount: number;
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** Says how many tray rows wait behind the open card, and shows them. */
export function TrayWaitingChip({
  hiddenCount,
  open,
  onToggle,
  compact = false,
}: WaitingRows & {
  /** Only the number on a phone or in a narrow chat. */
  readonly compact?: boolean;
}) {
  if (hiddenCount === 0) return null;
  return (
    <TrayChip
      aria-expanded={open}
      aria-label={open ? "Hide the other rows" : `Show ${hiddenCount} other waiting rows`}
      onClick={onToggle}
    >
      {open ? "Hide" : hiddenCount}{" "}
      <span className={compact ? "max-sm:hidden @max-md:hidden" : undefined}>
        {open ? "others" : "waiting"}
      </span>
      <ChevronDownIcon className={open ? "rotate-180" : undefined} />
    </TrayChip>
  );
}

/**
 * Shown while an approval or a folded question waits for the user. The tray then holds that one
 * card, and this line says how many other rows wait behind it.
 */
export function ComposerTrayTakeover(props: WaitingRows) {
  if (props.hiddenCount === 0) return null;
  return (
    <ComposerBanner.Attachment data-composer-tray-takeover="true">
      <div className="flex min-h-8 min-w-0 items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">Waiting for you</span>
        <TrayWaitingChip {...props} />
      </div>
    </ComposerBanner.Attachment>
  );
}
