import {
  useId,
  useLayoutEffect,
  useRef,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";

/** An in-content tab: DESIGN.md "Tabs", medium text when selected. `TabIndicator` draws the underline. */
export function underlineTabClass(selected: boolean, className?: string): string {
  return cn(
    "-mb-px flex shrink-0 items-center gap-1.5 border-b-2 border-transparent py-2 pointer-coarse:min-w-11 pointer-coarse:justify-center pointer-coarse:py-3 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
    selected ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
    className,
  );
}

/**
 * Wrap a tab label in this, with `data-label` set to the label. A hidden medium-weight copy
 * reserves the bold width, so selecting a tab never shifts its neighbors.
 */
export const TAB_LABEL_CLASS =
  "inline-flex flex-col after:invisible after:h-0 after:overflow-hidden after:font-medium after:content-[attr(data-label)]";

/**
 * The primary underline that slides to the selected tab of the tablist `listRef`. It moves with
 * transform only and writes its style directly, so a switch costs no React render and no layout.
 * `count` is the number of tabs, so adding or removing one moves the bar.
 */
export function TabIndicator({
  listRef,
  selected,
  count,
}: {
  listRef: RefObject<HTMLElement | null>;
  selected: number;
  count: number;
}) {
  const barRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    const bar = barRef.current;
    if (!list || !bar) return;
    // shortcut: a renamed tab with an unchanged count waits for the next resize, fine for fixed labels.
    const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')].slice(0, count);
    const tab = tabs[selected];
    const place = () => {
      bar.style.opacity = tab ? "1" : "0";
      if (tab) bar.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth})`;
    };
    place();
    // The first placement must not slide in from the left edge.
    const frame = requestAnimationFrame(() => (bar.dataset.ready = "true"));
    const stop = observeResize([list, ...tabs], place);
    return () => {
      cancelAnimationFrame(frame);
      stop();
    };
  }, [listRef, selected, count]);
  return (
    <span
      ref={barRef}
      aria-hidden
      data-tab-indicator=""
      className="pointer-events-none absolute bottom-0 left-0 h-0.5 w-px origin-left bg-primary opacity-0 data-ready:transition-transform data-ready:duration-200 data-ready:ease-drawer motion-reduce:transition-none!"
    />
  );
}

const KEY_STEP: Readonly<Record<string, (index: number, count: number) => number>> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

/**
 * Tabs inside content (a reply, a lesson). Roving focus: Tab enters the selected tab, arrow
 * keys, Home and End move between tabs. The panel is linked to its tab for screen readers.
 */
export function UnderlineTabs({
  label,
  tabs,
  selected,
  onSelect,
  size = "md",
  inset = false,
  children,
}: {
  label: string;
  tabs: ReadonlyArray<{ readonly label: string; readonly badge?: ReactNode }>;
  selected: number;
  onSelect: (index: number) => void;
  /** "sm" sits inside a chat reply; "md" heads a card. */
  size?: "sm" | "md";
  /** Pad the tab row to line up with card content. */
  inset?: boolean;
  /** The selected tab's panel. */
  children: ReactNode;
}) {
  const id = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = KEY_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const next = step(selected, tabs.length);
    onSelect(next);
    refs.current[next]?.focus();
  };
  return (
    <>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        className={cn(
          "relative flex overflow-x-auto border-b border-border",
          size === "sm" ? "gap-4" : "gap-5",
          inset && "px-4",
        )}
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, index) => {
          const isSelected = index === selected;
          return (
            <button
              // Labels may repeat and tabs never reorder, so the index is the stable key.
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
              ref={(node) => {
                refs.current[index] = node;
              }}
              id={`${id}-tab-${index}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${id}-panel`}
              tabIndex={isSelected ? 0 : -1}
              className={underlineTabClass(
                isSelected,
                size === "sm" ? "min-h-8 px-0.5 py-0" : undefined,
              )}
              onClick={() => onSelect(index)}
            >
              <span data-label={tab.label} className={TAB_LABEL_CLASS}>
                {tab.label}
              </span>
              {tab.badge}
            </button>
          );
        })}
        <TabIndicator listRef={listRef} selected={selected} count={tabs.length} />
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${selected}`}>
        {children}
      </div>
    </>
  );
}

/** The small count chip after a tab label. */
export function TabBadge({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-surface-raised px-1.5 text-2xs text-muted-foreground tabular-nums">
      {children}
    </span>
  );
}
