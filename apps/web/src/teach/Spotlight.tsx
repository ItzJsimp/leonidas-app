import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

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
  return (
    <SpotlightFrame rect={rect} onClose={close} onHole={tryIt} initialFocus={tryRef}>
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
      <SpotlightQuiet onClick={close}>Later</SpotlightQuiet>
    </SpotlightFrame>
  );
}

/** The small quiet text in the bottom right corner of a spotlight card: Later, Skip. */
export function SpotlightQuiet({
  onClick,
  children,
}: {
  readonly onClick: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="self-end rounded-sm px-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}

/**
 * The dim layer, the lit hole and the card. The update spotlight and the first-launch tour both
 * use it. With no `rect` the app is dimmed with no hole and the card sits in the middle.
 * The card moves aside when it would cover the round Help button.
 */
export function SpotlightFrame({
  rect,
  onClose,
  onHole,
  initialFocus,
  children,
}: {
  readonly rect: DOMRect | null;
  /** Esc and a click outside the card. */
  readonly onClose: () => void;
  /** A click on the lit control. */
  readonly onHole: () => void;
  readonly initialFocus: RefObject<HTMLElement | null>;
  readonly children: ReactNode;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState<number | null>(null);

  const width = Math.min(CARD_WIDTH, window.innerWidth - 16);
  const above = rect !== null && rect.bottom + CARD_ROOM > window.innerHeight;
  const left = rect
    ? Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    : (window.innerWidth - width) / 2;
  // One `translate` for every placement, so the card can glide from any stop to any other.
  const top = !rect
    ? `calc(${window.innerHeight / 2}px - 50%)`
    : above
      ? `calc(${rect.top - 14}px - 100%)`
      : `${rect.bottom + 14}px`;

  // Where the card would sit with no nudge, from numbers, so a nudge never changes the answer.
  // It runs after each render, because new text changes the card height.
  useLayoutEffect(() => {
    const height = cardRef.current?.offsetHeight ?? 0;
    const help = document.querySelector(".leo-help:not(.leo-help-panel)")?.getBoundingClientRect();
    if (!help || help.width === 0 || height === 0) return setNudge(null);
    const cardTop = !rect
      ? (window.innerHeight - height) / 2
      : above
        ? rect.top - 14 - height
        : rect.bottom + 14;
    const overlaps =
      left < help.right + 8 &&
      left + width > help.left - 8 &&
      cardTop < help.bottom + 8 &&
      cardTop + height > help.top - 8;
    setNudge(overlaps ? Math.max(8, help.left - 8 - width) : null);
  });

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Popup
          initialFocus={initialFocus}
          className="fixed inset-0 z-50 transition-opacity duration-240 ease-drawer outline-none starting:opacity-0"
          data-slot="spotlight"
        >
          {rect ? (
            <button
              type="button"
              tabIndex={-1}
              aria-hidden
              onClick={onHole}
              className="absolute top-0 left-0 cursor-pointer rounded-lg outline-2 outline-white transition-[translate] duration-240 ease-drawer motion-reduce:transition-none"
              style={{
                boxShadow: "0 0 0 200vmax rgb(0 0 0 / 0.66)",
                translate: `${rect.left - 5}px ${rect.top - 5}px`,
                width: rect.width + 10,
                height: rect.height + 10,
              }}
            />
          ) : (
            <div aria-hidden className="absolute inset-0 bg-black/65" />
          )}
          <div
            ref={cardRef}
            className="absolute top-0 left-0 flex flex-col gap-2 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg transition-[translate,scale] duration-240 ease-drawer starting:scale-97 motion-reduce:transition-none"
            style={{ translate: `${nudge ?? left}px ${top}`, width }}
          >
            {children}
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
