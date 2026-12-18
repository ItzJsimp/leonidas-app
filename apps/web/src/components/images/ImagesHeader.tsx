import { useRef, type KeyboardEvent, type ReactNode } from "react";

import { isElectron } from "~/env";
import { cn } from "~/lib/utils";
import { TAB_LABEL_CLASS, TabIndicator } from "~/components/ui/underlineTabs";
import { nextTabIndex, type WindowTab } from "../twoState/WindowHeader";

// The design sets the tab labels at 13 px and the title at 15 px.
// oxlint-disable-next-line shadcn/no-arbitrary-values -- the design sits between two type tokens.
const TAB_TEXT = "text-[13px]";
// oxlint-disable-next-line shadcn/no-arbitrary-values -- the design sits between two type tokens.
const TITLE_TEXT = "text-[15px]";

/**
 * The Images header (Doop `oUT93hhegy`): title, four underline tabs and the actions on one 48 px
 * row. Under 728 px the tabs drop to their own row under the title and the actions.
 */
export function ImagesHeader({
  tabs,
  active,
  onSelect,
  actions,
}: {
  readonly tabs: readonly WindowTab[];
  readonly active: string;
  readonly onSelect: (id: string) => void;
  readonly actions?: ReactNode;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next = nextTabIndex(event.key, index, tabs.length);
    const tab = next === null ? undefined : tabs[next];
    if (next === null || !tab) return;
    event.preventDefault();
    tabRefs.current[next]?.focus();
    onSelect(tab.id);
  };
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-end gap-x-6 border-b border-border bg-background px-5 max-[727px]:gap-x-2 max-[727px]:pl-14",
        // The top-right corner buttons sit over the page when no chat claims them.
        // oxlint-disable-next-line shadcn/no-arbitrary-values -- the corner offset is a runtime variable.
        "min-[728px]:[[data-shell-corner]_&]:pr-[calc(var(--workspace-controls-right)+4.5rem)]!",
        isElectron && "drag-region",
      )}
    >
      <h1
        className={cn(
          "font-semibold leading-none whitespace-nowrap min-[728px]:mb-3 max-[727px]:flex max-[727px]:h-13 max-[727px]:items-center",
          TITLE_TEXT,
        )}
      >
        Images
      </h1>
      {/* oxlint-disable-next-line t3code/require-group-keyboard -- each tab handles the arrow keys. */}
      <div
        ref={listRef}
        role="tablist"
        aria-label="Images sections"
        className="relative order-3 flex min-w-0 gap-5 overflow-x-auto overflow-y-hidden max-[727px]:basis-full min-[728px]:order-2"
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
              id={`images-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls="images-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "-mb-px shrink-0 rounded-t-sm border-b-2 border-transparent py-3 whitespace-nowrap transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none pointer-coarse:min-w-11 pointer-coarse:text-center",
                TAB_TEXT,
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
      {actions ? (
        // oxlint-disable-next-line shadcn/no-arbitrary-values -- on the phone only the title row dodges the corner buttons.
        <div className="order-2 ml-auto flex min-w-0 items-center justify-end gap-2 max-[727px]:h-13 max-[727px]:[[data-shell-corner]_&]:pr-[calc(var(--workspace-controls-right)+4.5rem)] min-[728px]:order-3 min-[728px]:h-12">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
