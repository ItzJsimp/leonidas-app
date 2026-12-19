import { useEffect, useState, type ReactElement } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { sendUsageEvent } from "~/lib/usageAnalytics/sendUsageEvent";
import { cn } from "~/lib/utils";

import { fillAi, guideFor, guideName, type Guide } from "./guides";
import { useAiName } from "./useAiName";

/** How long the short line shows before the full card grows (the teaching spec, surface 1). */
export const GUIDE_CARD_DELAY_MS = 1000;

/** True once `open` has stayed true for `delayMs`. It resets when `open` ends. */
export function useGrownAfter(open: boolean, delayMs: number = GUIDE_CARD_DELAY_MS): boolean {
  const [grownFor, setGrownFor] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setGrownFor(true), delayMs);
    return () => {
      clearTimeout(timer);
      setGrownFor(false);
    };
  }, [open, delayMs]);
  return open && grownFor;
}

/** The size of each picture that `scripts/make-guide-pictures.py` writes. It stops layout shift. */
const PICTURE_WIDTH = 640;
const PICTURE_HEIGHT = 400;

/** The full card: name, line, what a term means, a picture, and one pro move. */
export function GuideCard({ guide, ai }: { readonly guide: Guide; readonly ai: string | null }) {
  const move = guide.moves[0];
  // The real picture shows first. The old drawing stays for a guide with no file.
  const [pictureMissing, setPictureMissing] = useState(false);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 py-1 text-left" data-slot="guide-card">
      <p className="text-sm font-semibold wrap-anywhere">{guideName(guide, ai)}</p>
      <p>{fillAi(guide.line, ai)}</p>
      {guide.about ? <p>{fillAi(guide.about, ai)}</p> : null}
      {!pictureMissing ? (
        <img
          src={`/guides/${guide.id}.webp`}
          alt=""
          width={PICTURE_WIDTH}
          height={PICTURE_HEIGHT}
          decoding="async"
          className="h-auto w-full rounded-md border border-border"
          onError={() => setPictureMissing(true)}
        />
      ) : guide.picture ? (
        <div aria-hidden className="flex flex-col gap-1 rounded-md border border-border p-1.5">
          {guide.picture.map((row, index) => (
            <div
              key={row}
              className={cn(
                "truncate rounded-sm px-1.5 py-1 text-xs",
                index === 0
                  ? "bg-primary/14 text-primary ring-1 ring-primary/40"
                  : "bg-secondary text-secondary-foreground",
              )}
            >
              {row}
            </div>
          ))}
        </div>
      ) : null}
      {move ? (
        <p>
          <span className="font-semibold">Pro move.</span> {fillAi(move, ai)}
        </p>
      ) : null}
    </div>
  );
}

/** It mounts only while the tooltip is open, so a closed tab never looks up the AI's name. */
function GuideTipBody({ guide, grown }: { readonly guide: Guide; readonly grown: boolean }) {
  const ai = useAiName();
  return grown ? <GuideCard guide={guide} ai={ai} /> : fillAi(guide.line, ai);
}

/**
 * The tooltip for a tab, a sidebar heading or a named feature. The short line shows first. The full
 * card grows 1 second after it opens, by hover or by keyboard focus. A small button keeps `Tip`.
 */
export function GuideTip({
  guideId,
  children,
}: {
  readonly guideId: string;
  readonly children: ReactElement;
}) {
  const guide = guideFor(guideId);
  const [open, setOpen] = useState(false);
  const grown = useGrownAfter(open);
  // The full card is the guide. The send does nothing unless the Usage switch is on.
  useEffect(() => {
    if (grown) sendUsageEvent("guide_opened");
  }, [grown]);
  if (!guide) return children;
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger render={children} />
      {/* Beside the sidebar, so the card never covers the other tabs. */}
      <TooltipPopup
        side="right"
        align="start"
        sideOffset={8}
        className={grown ? "min-w-60 max-w-72" : undefined}
      >
        <GuideTipBody guide={guide} grown={grown} />
      </TooltipPopup>
    </Tooltip>
  );
}
