import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";

import { fillAi, type GuideNews } from "./guides";
import { useSpotlightStore } from "./spotlightStore";
import { useHoldTips } from "./tipHold";
import { useAiName } from "./useAiName";

const CARD_WIDTH = 288;
/** Room the card needs under the highlight before it moves above it. */
const CARD_ROOM = 260;

function measure(target: string): DOMRect | null {
  const rect = document.querySelector(target)?.getBoundingClientRect();
  return rect && rect.width > 0 ? rect : null;
}

/** The blue dot on the tab of a feature the user put off. It goes when they try the feature. */
export function NewDot({ featureId }: { readonly featureId: string }) {
  const later = useSpotlightStore((state) => state.features[featureId] === "later");
  return later ? (
    <span data-slot="new-dot" className="ml-auto size-2 shrink-0 rounded-full bg-info">
      <span className="sr-only">Something new</span>
    </span>
  ) : null;
}

/**
 * Dim the app, light up one control and explain it in a card. It dims once per feature for each
 * user. "Later" leaves a dot on the tab until the user tries the feature. The first-launch tour
 * uses this component too.
 */
export function Spotlight({
  featureId,
  target,
  news,
  onTry,
}: {
  readonly featureId: string;
  /** A CSS selector for the control to light up. */
  readonly target: string;
  readonly news: GuideNews;
  readonly onTry: () => void;
}) {
  const seen = useSpotlightStore((state) => state.features[featureId] !== undefined);
  const dimmed = useSpotlightStore((state) => state.dimmed);
  const tried = useSpotlightStore((state) => state.tried);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const tryRef = useRef<HTMLButtonElement>(null);
  const ai = useAiName();
  useHoldTips(rect !== null);

  useEffect(() => {
    if (seen) return;
    // One frame later, so the control has been laid out.
    const frame = requestAnimationFrame(() => {
      const found = measure(target);
      if (!found) return;
      setRect(found);
      // Saved as soon as it shows, so a restart never dims the same feature again.
      dimmed(featureId);
    });
    return () => cancelAnimationFrame(frame);
  }, [seen, target, featureId, dimmed]);

  const open = rect !== null;
  useEffect(() => {
    if (!open) return;
    const follow = () => setRect((current) => measure(target) ?? current);
    window.addEventListener("resize", follow);
    return () => window.removeEventListener("resize", follow);
  }, [open, target]);

  if (!rect) return null;
  const close = () => setRect(null);
  const tryIt = () => {
    tried(featureId);
    close();
    onTry();
  };
  const above = rect.bottom + CARD_ROOM > window.innerHeight;
  const left = Math.max(8, Math.min(rect.right - CARD_WIDTH, window.innerWidth - CARD_WIDTH - 8));
  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          initialFocus={tryRef}
          className="fixed inset-0 z-50 outline-none"
          data-slot="spotlight"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={tryIt}
            className="absolute cursor-pointer rounded-lg outline-2 outline-white"
            style={{
              boxShadow: "0 0 0 200vmax rgb(0 0 0 / 0.66)",
              left: rect.left - 5,
              top: rect.top - 5,
              width: rect.width + 10,
              height: rect.height + 10,
            }}
          />
          <div
            className="absolute flex flex-col gap-2 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg"
            style={{
              left,
              width: CARD_WIDTH,
              ...(above
                ? { bottom: window.innerHeight - rect.top + 14 }
                : { top: rect.bottom + 14 }),
            }}
          >
            <span className="self-start rounded-full bg-info/15 px-2 text-xs font-medium text-info-foreground">
              New
            </span>
            <DialogPrimitive.Title className="text-base font-semibold">
              {fillAi(news.title, ai)}
            </DialogPrimitive.Title>
            <DialogPrimitive.Description className="text-sm">
              {fillAi(news.line, ai)}
            </DialogPrimitive.Description>
            <div aria-hidden className="flex flex-col gap-1">
              {news.picture.map((row) => (
                <div key={row} className="truncate rounded-md bg-secondary px-2 py-1 text-xs">
                  {fillAi(row, ai)}
                </div>
              ))}
            </div>
            <Button ref={tryRef} className="mt-1 w-full" onClick={tryIt}>
              Try it now
            </Button>
            <button
              type="button"
              onClick={close}
              className="self-end rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              Later
            </button>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
