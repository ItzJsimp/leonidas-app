import { ChevronDownIcon, InfoIcon, StickyNoteIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerBanner, type ComposerBannerVariant } from "./ComposerBanner";
import { observeResize } from "~/lib/observeResize";

// Match the duration-220 exit transition before removing a dismissed notice.
const DISMISS_TRANSITION_MS = 220;

export interface ComposerBannerStackItem {
  readonly id: string;
  readonly variant: ComposerBannerVariant;
  /** A note is information only. Notes fold into the Notes chip instead of taking a row. */
  readonly priority?: "urgent" | "activity" | "notice" | "note";
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly children?: ReactNode;
  readonly actions?: ReactNode;
  readonly dismissLabel?: string;
  readonly onDismiss?: () => void;
}

export type ComposerBannerStackContent = Pick<
  ComposerBannerStackItem,
  "id" | "variant" | "priority"
> & { readonly content: ReactNode };

type ComposerBannerStackEntry = ComposerBannerStackItem | ComposerBannerStackContent;

function bannerPriority(item: ComposerBannerStackEntry) {
  if (item.priority === "activity") {
    return 0;
  }
  if (item.priority === "urgent" || item.variant === "error" || item.variant === "warning") {
    return 1;
  }
  return item.priority === "note" ? 3 : 2;
}

interface ComposerBannerStackProps {
  readonly className?: string;
  readonly items: ReadonlyArray<ComposerBannerStackEntry>;
  /** Attachments that sit between the stacked notices and the front item, such as the queue.
      The stacked notices peek above the whole column, never from between two attachments. */
  readonly attachedAbove?: ReactNode;
  /** Chips that sit on the tray header line, left of the Notes chip. */
  readonly headerChips?: ReactNode;
}

/** The tray shows this many rows. Notices past the limit fold into one "N more" row. */
const TRAY_VISIBLE_ROWS = 3;

/** How many notices show, given the live activity rows that always show. At least one. */
export function visibleNoticeCount(noticeCount: number, activityCount: number, expanded: boolean) {
  if (expanded) return noticeCount;
  return Math.min(noticeCount, Math.max(1, TRAY_VISIBLE_ROWS - activityCount));
}

// The "show all" choice lasts until the app closes and applies to every thread.
let allRowsShownForSession = false;

export function ComposerBannerStack({
  className,
  items,
  attachedAbove,
  headerChips,
}: ComposerBannerStackProps) {
  const [expanded, setExpandedState] = useState(allRowsShownForSession);
  const setExpanded = (next: boolean) => {
    allRowsShownForSession = next;
    setExpandedState(next);
  };
  const [requestedExitingItemId, setExitingItemId] = useState<string | null>(null);
  const dismissTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitingItemId =
    requestedExitingItemId !== null && items.some((item) => item.id === requestedExitingItemId)
      ? requestedExitingItemId
      : null;

  useEffect(() => {
    return () => {
      if (dismissTimeoutRef.current) {
        clearTimeout(dismissTimeoutRef.current);
      }
    };
  }, []);

  // One joined card: notices on top (most severe first), activity rows below.
  const orderedItems = items.toSorted((a, b) => bannerPriority(a) - bannerPriority(b));
  const activityItems = orderedItems.filter((item) => item.priority === "activity");
  const noteItems = orderedItems.filter((item) => item.priority === "note");
  const noticeItems = orderedItems.filter(
    (item) => item.priority !== "activity" && item.priority !== "note",
  );
  const shownNoticeCount = visibleNoticeCount(noticeItems.length, activityItems.length, expanded);
  const shownNotices = noticeItems.slice(0, shownNoticeCount);
  const hiddenNoticeCount = noticeItems.length - shownNotices.length;
  const canFold = hiddenNoticeCount > 0 || (expanded && noticeItems.length > 1);

  const requestDismiss = (item: ComposerBannerStackEntry) => {
    if (!("onDismiss" in item) || !item.onDismiss || exitingItemId) {
      return;
    }
    setExitingItemId(item.id);
    if (dismissTimeoutRef.current) {
      clearTimeout(dismissTimeoutRef.current);
    }
    dismissTimeoutRef.current = setTimeout(() => {
      dismissTimeoutRef.current = null;
      item.onDismiss?.();
    }, DISMISS_TRANSITION_MS);
  };

  const renderRow = (item: ComposerBannerStackEntry, last: boolean) => (
    <ComposerBanner.Attachment
      key={item.id}
      className={cn(last && "mb-0", className)}
      data-composer-banner-drawer="true"
      data-chat-composer-collapsed-controls="true"
    >
      <div
        className={cn(
          "relative transition-[opacity,translate] duration-220 ease-drawer",
          exitingItemId === item.id
            ? "pointer-events-none translate-y-16 opacity-0 motion-reduce:translate-y-0"
            : "opacity-100",
        )}
      >
        <ComposerBannerStackAlert
          item={item}
          attached
          exiting={exitingItemId === item.id}
          onDismissRequest={() => requestDismiss(item)}
        />
      </div>
    </ComposerBanner.Attachment>
  );

  return (
    <>
      {headerChips || noteItems.length > 0 ? (
        <ComposerBanner.Attachment data-composer-tray-header="true">
          <div className="flex min-h-8 min-w-0 items-center gap-1.5 px-2 py-1">
            {headerChips}
            {noteItems.length > 0 ? (
              <NotesChip count={noteItems.length}>
                {noteItems.map((item) => renderRow(item, false))}
              </NotesChip>
            ) : null}
          </div>
        </ComposerBanner.Attachment>
      ) : null}
      {noticeItems.length > 0 ? (
        <ComposerBanner.Attachment
          data-composer-notice-card="true"
          className="max-h-[35dvh] overflow-y-auto overscroll-contain"
        >
          {shownNotices.map((item, index) => renderRow(item, index === shownNotices.length - 1))}
          {canFold ? (
            <ComposerBanner.Root density="comfortable" variant="default">
              <ComposerBanner.Row
                render={
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={expanded ? "Show fewer notices" : "Show more notices"}
                    onClick={() => setExpanded(!expanded)}
                  />
                }
              >
                <ComposerBanner.Icon>
                  <ComposerBanner.ToggleIcon expanded={expanded} />
                </ComposerBanner.Icon>
                <ComposerBanner.Content className="text-muted-foreground">
                  <span className="min-w-0 truncate">
                    {expanded ? "Show fewer" : `${hiddenNoticeCount} more`}
                  </span>
                </ComposerBanner.Content>
              </ComposerBanner.Row>
            </ComposerBanner.Root>
          ) : null}
        </ComposerBanner.Attachment>
      ) : null}
      {attachedAbove}
      {activityItems.map((item, index) => renderRow(item, index === activityItems.length - 1))}
    </>
  );
}

/** A small pill for the tray header line. */
export function TrayChip({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "relative touch-hit inline-flex h-6 items-center gap-1.5 rounded-full border border-border bg-card px-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-3 [&_svg]:shrink-0",
        className,
      )}
      {...props}
    />
  );
}

/** Information-only notes: one chip opens a menu with every note and its actions. */
function NotesChip({ count, children }: { readonly count: number; readonly children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger
        render={
          <TrayChip aria-label={`Notes: ${count}. Open notes.`}>
            <StickyNoteIcon />
            Notes
            <span className="font-medium tabular-nums text-foreground">{count}</span>
            <ChevronDownIcon />
          </TrayChip>
        }
      />
      <PopoverPopup
        aria-label="Notes"
        side="top"
        align="start"
        className="w-[min(26rem,calc(100vw-2rem))] [&_[data-slot=composer-banner-attachment]]:w-full"
      >
        {children}
      </PopoverPopup>
    </Popover>
  );
}

/** Upstream #25401: clips a notice line and shows the full text in a details popover. */
const SUBPIXEL_ROUNDING = 0.001;

export function NoticeText({
  children,
  className,
  detailsLabel,
}: {
  readonly children: ReactNode;
  readonly className: string;
  readonly detailsLabel: string;
}) {
  const textRef = useRef<HTMLSpanElement>(null);
  const detailsRef = useRef<HTMLButtonElement>(null);
  const [detailsAtWidth, setDetailsAtWidth] = useState<number | null>(null);
  const showDetails = detailsAtWidth !== null;

  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text) return;
    const banner = text.closest("[data-slot=composer-banner]");
    const range = document.createRange();
    const measure = () => {
      // Ignore the space taken by the details button itself so it cannot
      // sustain its own overflow after the text would otherwise fit.
      const recoveredWidth = detailsRef.current ? detailsRef.current.offsetWidth + 4 : 0;
      const hidden = getComputedStyle(text).position === "absolute";
      const overflowing =
        hidden ||
        [text, ...text.querySelectorAll("*")].some((element) => {
          // A range spans laid-out content only; scrollWidth also counts positioned layers
          // such as a link's touch hit area, which overflow without cutting any text.
          // The two rects can disagree by float rounding (~0.00001px on phones); real
          // overflow is at least one layout unit, 1/64 of a device pixel.
          range.selectNodeContents(element);
          return (
            range.getBoundingClientRect().width >
            element.getBoundingClientRect().width + recoveredWidth + SUBPIXEL_ROUNDING
          );
        });
      // The button's width can wrap the banner's actions onto a second row, which gives
      // the text room and removes the button, which unwraps the row again. Once shown,
      // the button stays until the banner itself gets wider than where it appeared.
      const width = banner?.clientWidth ?? text.clientWidth;
      setDetailsAtWidth((shownAt) =>
        overflowing
          ? (shownAt ?? width)
          : banner && shownAt !== null && width <= shownAt
            ? shownAt
            : null,
      );
    };
    measure();
    const stopObserving = observeResize([text, banner ?? text], measure);
    let content = text.textContent;
    const mutations = new MutationObserver(() => {
      if (text.textContent !== content) {
        content = text.textContent;
        setDetailsAtWidth(null);
      }
      measure();
    });
    mutations.observe(text, { childList: true, subtree: true, characterData: true });
    return () => {
      stopObserving();
      mutations.disconnect();
    };
  }, []);

  return (
    <span className="contents">
      <span ref={textRef} className={className}>
        {children}
      </span>
      {showDetails ? (
        <Popover>
          <PopoverTrigger
            openOnHover
            render={
              <Button
                ref={detailsRef}
                size="icon-xs"
                variant="ghost-muted"
                aria-label={detailsLabel}
                className="flex-none"
              />
            }
          >
            <InfoIcon />
          </PopoverTrigger>
          <PopoverPopup
            aria-label="Notice details"
            tooltipStyle
            side="top"
            className="max-w-[min(30rem,calc(100vw-2rem))] whitespace-normal wrap-anywhere [--inline-button-text-align:start] [--inline-button-white-space:normal] [&_[data-slot=inline-button]]:max-w-full"
          >
            <ComposerBanner.Scroll>{children}</ComposerBanner.Scroll>
          </PopoverPopup>
        </Popover>
      ) : null}
    </span>
  );
}

/** Keep full descriptions reachable only when their inline copy is clipped. */
function NoticeDescription({ children }: { children: ReactNode }) {
  const descriptionRef = useRef<HTMLSpanElement>(null);
  const detailsRef = useRef<HTMLButtonElement>(null);
  const [showDetails, setShowDetails] = useState(false);

  useLayoutEffect(() => {
    const description = descriptionRef.current;
    if (!description) return;
    const measure = () => {
      // Ignore the space taken by the details button itself so it cannot
      // sustain its own overflow after the description would otherwise fit.
      const recoveredWidth = detailsRef.current ? detailsRef.current.offsetWidth + 4 : 0;
      const hidden = getComputedStyle(description).position === "absolute";
      setShowDetails(
        hidden ||
          [description, ...description.querySelectorAll("*")].some(
            (element) => element.scrollWidth > element.clientWidth + recoveredWidth,
          ),
      );
    };
    measure();
    const stopObserving = observeResize(description, measure);
    // A child can reveal new text without resizing its clipped box.
    const mutations = new MutationObserver(measure);
    mutations.observe(description, { childList: true, subtree: true, characterData: true });
    return () => {
      stopObserving();
      mutations.disconnect();
    };
  }, []);

  return (
    <span className="contents">
      <span
        ref={descriptionRef}
        className="w-0 min-w-0 grow truncate text-muted-foreground @max-[400px]:sr-only"
      >
        {children}
      </span>
      {showDetails ? (
        <Popover>
          <PopoverTrigger
            openOnHover
            render={
              <Button
                ref={detailsRef}
                size="icon-xs"
                variant="ghost-muted"
                aria-label="Show notice details"
                className="flex-none"
              />
            }
          >
            <InfoIcon />
          </PopoverTrigger>
          <PopoverPopup
            aria-label="Notice details"
            tooltipStyle
            side="top"
            className="max-w-[min(30rem,calc(100vw-2rem))] whitespace-normal wrap-anywhere [--inline-button-text-align:start] [--inline-button-white-space:normal] [&_[data-slot=inline-button]]:max-w-full"
          >
            <ComposerBanner.Scroll className="max-h-[min(var(--available-height),24rem,40dvh)]">
              {children}
            </ComposerBanner.Scroll>
          </PopoverPopup>
        </Popover>
      ) : null}
    </span>
  );
}

/** Row actions read as outline buttons, so a row action never looks like plain text. */
const ROW_ACTION_BUTTONS = cn(
  "contents",
  "[&_[data-slot=button]]:border-input [&_[data-slot=button]]:bg-popover dark:[&_[data-slot=button]]:bg-input/32",
  "[&_[data-slot=button]:hover]:bg-accent/50",
);

function ComposerBannerStackAlert({
  item,
  attached,
  exiting,
  onDismissRequest,
}: {
  readonly item: ComposerBannerStackEntry;
  readonly attached: boolean;
  readonly exiting: boolean;
  readonly onDismissRequest: () => void;
}) {
  if ("content" in item) {
    return (
      <ComposerBanner.Root
        density="comfortable"
        placement={attached ? "attached" : "floating"}
        variant={item.variant}
      >
        {item.content}
      </ComposerBanner.Root>
    );
  }
  return (
    <ComposerBanner.Root
      role="alert"
      placement={attached ? "attached" : "floating"}
      variant={item.variant}
      density="comfortable"
    >
      <ComposerBanner.Row layout="wrap-actions">
        <ComposerBanner.Icon className="h-(--composer-banner-icon-column) self-start">
          {item.icon}
        </ComposerBanner.Icon>
        <ComposerBanner.Content className="whitespace-nowrap">
          <span className="min-w-0 truncate font-medium leading-7 sm:leading-6">{item.title}</span>
          {item.description ? <NoticeDescription>{item.description}</NoticeDescription> : null}
        </ComposerBanner.Content>
        {item.actions || item.onDismiss ? (
          <ComposerBanner.Actions>
            <span className={ROW_ACTION_BUTTONS}>{item.actions}</span>
            {item.onDismiss ? (
              <ComposerBanner.Dismiss
                aria-label={item.dismissLabel ?? "Dismiss warning"}
                disabled={exiting}
                onClick={onDismissRequest}
              />
            ) : null}
          </ComposerBanner.Actions>
        ) : null}
      </ComposerBanner.Row>
      {item.children ? <ComposerBanner.Children>{item.children}</ComposerBanner.Children> : null}
    </ComposerBanner.Root>
  );
}
