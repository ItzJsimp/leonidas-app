import { LibraryBigIcon } from "lucide-react";
import { useRef, type KeyboardEvent, type ReactNode } from "react";

import { nextTabIndex, type WindowTab } from "~/components/twoState/RailWindow";
import { cn } from "~/lib/utils";

/** Icon tile, big title and counts line, then pill view tabs on the left and the search on the right. */
export function LibraryHeader(props: {
  readonly tabs: readonly WindowTab[];
  readonly active: string | undefined;
  readonly onSelect: (id: string) => void;
  readonly counts?: ReactNode;
  readonly search?: ReactNode;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const next = nextTabIndex(event.key, index, props.tabs.length);
    const tab = next === null ? undefined : props.tabs[next];
    if (next === null || !tab) return;
    event.preventDefault();
    refs.current[next]?.focus();
    props.onSelect(tab.id);
  };
  return (
    <header className="flex flex-col gap-4">
      <div className="flex items-center gap-4 max-[727px]:pl-12 [[data-column-hidden]_&]:pl-12">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary"
        >
          <LibraryBigIcon className="size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="text-3xl leading-9 font-semibold tracking-tight max-sm:text-2xl">
            Skills
          </h1>
          {props.counts ? <p className="text-sm text-muted-foreground">{props.counts}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        {/* oxlint-disable-next-line t3code/require-group-keyboard -- each tab handles the arrow keys. */}
        <div role="tablist" aria-label="Skills sections" className="flex gap-1 overflow-x-auto">
          {props.tabs.map((tab, index) => {
            const selected = tab.id === props.active;
            return (
              <button
                key={tab.id}
                ref={(element) => {
                  refs.current[index] = element;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => props.onSelect(tab.id)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={cn(
                  "min-h-8 shrink-0 rounded-lg px-3 text-sm whitespace-nowrap transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:min-h-11",
                  selected
                    ? "bg-accent font-medium text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {props.search}
      </div>
    </header>
  );
}
