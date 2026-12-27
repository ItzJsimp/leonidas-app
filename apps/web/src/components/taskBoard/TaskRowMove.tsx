import { ArrowDownIcon, ArrowUpIcon } from "lucide-react";
import type { Ref } from "react";

import { Button } from "~/components/ui/button";

/** The phone's move up and move down buttons, in place of drag. */
export function RowMoveButtons(props: {
  readonly id: string;
  readonly title: string;
  readonly up: boolean;
  readonly down: boolean;
  readonly onStep: (id: string, direction: -1 | 1) => void;
}) {
  return (
    <span className="relative z-10 flex shrink-0 items-center">
      <Button
        aria-label={`Move ${props.title} up`}
        className="max-sm:size-11"
        disabled={!props.up}
        onClick={() => props.onStep(props.id, -1)}
        size="icon-sm"
        variant="ghost-muted"
      >
        <ArrowUpIcon />
      </Button>
      <Button
        aria-label={`Move ${props.title} down`}
        className="max-sm:size-11"
        disabled={!props.down}
        onClick={() => props.onStep(props.id, 1)}
        size="icon-sm"
        variant="ghost-muted"
      >
        <ArrowDownIcon />
      </Button>
    </span>
  );
}

/** The line that shows where a dragged row lands. */
export function RowDropLine({ ref }: { readonly ref: Ref<HTMLDivElement> }) {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 rounded-full bg-primary"
      hidden
      ref={ref}
    />
  );
}
