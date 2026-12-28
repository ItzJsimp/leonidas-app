import { useRef, type KeyboardEvent, type ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { HIDDEN_COLUMN_INSET_CLASS } from "~/workspaceTitlebar";
import { TAB_LABEL_CLASS, TabIndicator } from "~/components/ui/underlineTabs";

// The design sets tab labels at 13 px, between the xs and sm tokens.
// oxlint-disable-next-line shadcn/no-arbitrary-values
const TAB_TEXT = "text-[13px]";
const TAB_CLASS = `-mb-px shrink-0 rounded-t-sm border-b-2 border-transparent py-2 pointer-coarse:min-w-11 pointer-coarse:py-3 pointer-coarse:text-center ${TAB_TEXT} whitespace-nowrap transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none`;
const NO_TABS: readonly WindowTab[] = [];

export interface WindowTab {
  readonly id: string;
  readonly label: string;
}

/** The index a tab key moves to, or null when the key does nothing. */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  if (count === 0) return null;
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

/**
 * The top of every rail window: a title row (title and count left, actions right) and optional
 * underline tabs. `idBase` ties each tab to the panel `${idBase}-panel`.
 */
export function WindowHeader({
  title,
  count,
  actions,
  tabs = NO_TABS,
  active,
  onSelect,
  idBase,
  inlineActions = false,
  icon,
  className,
}: {
  readonly title: string;
  /** With an icon the title is a large page heading, as the Tasks page draws it. */
  readonly icon?: ReactNode;
  readonly className?: string;
  readonly count?: number;
  readonly actions?: ReactNode;
  readonly tabs?: readonly WindowTab[];
  readonly active?: string | undefined;
  readonly onSelect?: (id: string) => void;
  readonly idBase?: string;
  /** Keep the actions on the title row at phone width, at their own size. */
  readonly inlineActions?: boolean;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next = nextTabIndex(event.key, index, tabs.length);
    if (next === null) return;
    event.preventDefault();
    const tab = tabs[next];
    if (!tab) return;
    tabRefs.current[next]?.focus();
    onSelect?.(tab.id);
  };

  return (
    <>
      <header
        className={cn(
          // A narrow pane wraps the actions under the title instead of cutting the title.
          "flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 max-[727px]:pl-14",
          HIDDEN_COLUMN_INSET_CLASS,
          // The top-right corner buttons sit over the page when no chat claims them.
          "min-[728px]:[[data-shell-corner]_&]:pr-[calc(var(--workspace-controls-right)+var(--shell-corner-width))]!",
          isElectron && "drag-region",
          className,
        )}
      >
        {/* oxlint-disable-next-line shadcn/no-arbitrary-values -- on the phone only the title row dodges the corner buttons. */}
        <div className="flex shrink-0 items-baseline gap-2 max-[727px]:[[data-shell-corner]_&]:pr-[calc(var(--workspace-controls-right)+4.5rem)]">
          {icon ? (
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center self-center rounded-lg bg-state text-state-foreground [&>svg]:size-5"
            >
              {icon}
            </span>
          ) : null}
          <h1
            className={cn(
              "font-semibold whitespace-nowrap",
              icon ? "self-center text-2xl" : "text-base",
            )}
          >
            {title}
          </h1>
          {count === undefined ? null : (
            <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{count}</span>
          )}
        </div>
        {actions ? (
          <div
            className={cn(
              "flex min-w-0 items-center justify-end gap-2",
              inlineActions
                ? "flex-1"
                : "flex-wrap max-sm:w-full max-sm:justify-stretch max-sm:[&>button]:flex-1 max-sm:[&>[data-window-search]]:order-first max-sm:[&>[data-window-search]]:w-full",
            )}
          >
            {actions}
          </div>
        ) : null}
      </header>
      {tabs.length > 0 ? (
        // oxlint-disable-next-line t3code/require-group-keyboard -- each tab handles the arrow keys.
        <div
          ref={listRef}
          role="tablist"
          aria-label={`${title} sections`}
          className="relative flex shrink-0 gap-4 overflow-x-auto border-b border-border px-4"
        >
          {tabs.map((tab, index) => {
            const selected = tab.id === active;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={idBase ? `${idBase}-tab-${tab.id}` : undefined}
                aria-selected={selected}
                aria-controls={idBase ? `${idBase}-panel` : undefined}
                tabIndex={selected ? 0 : -1}
                onClick={() => onSelect?.(tab.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={cn(
                  TAB_CLASS,
                  selected
                    ? "font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span data-label={tab.label} className={TAB_LABEL_CLASS}>
                  {tab.label}
                </span>
              </button>
            );
          })}
          <TabIndicator
            listRef={listRef}
            selected={tabs.findIndex((tab) => tab.id === active)}
            count={tabs.length}
          />
        </div>
      ) : null}
    </>
  );
}
