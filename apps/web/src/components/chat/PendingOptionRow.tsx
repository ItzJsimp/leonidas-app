import { CheckIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "~/lib/utils";

export const pendingOptionBadgeClass = (selected: boolean) =>
  cn(
    "inline-flex size-5 shrink-0 items-center justify-center rounded-md border font-mono text-2xs font-semibold tabular-nums transition-colors duration-150",
    selected
      ? "border-state bg-state text-state-foreground"
      : "border-border bg-foreground/8 text-foreground/85",
  );

/** One choice in a question or permission card: a badge, a label, and what it leads to. */
export function PendingOptionRow({
  badge,
  label,
  recommended = false,
  description,
  selected,
  marked = false,
  className,
  ...button
}: Omit<ComponentProps<"button">, "children"> & {
  readonly badge: ReactNode;
  readonly label: string;
  readonly recommended?: boolean | undefined;
  readonly description?: ReactNode;
  readonly selected: boolean;
  /** Shows a check mark in the badge while selected. */
  readonly marked?: boolean | undefined;
}) {
  return (
    <button
      {...button}
      type="button"
      className={cn(
        "group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-start outline-none transition-[background-color,border-color] duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:min-h-11",
        selected
          ? "border-state/65 bg-state/12 text-foreground"
          : "border-border bg-muted/20 text-foreground hover:border-foreground/20 hover:bg-muted/40",
        button.disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className,
      )}
    >
      <span aria-hidden="true" className={cn(pendingOptionBadgeClass(selected), "mt-0.5")}>
        {marked && selected ? <CheckIcon className="size-3" /> : badge}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-foreground wrap-anywhere">{label}</span>
          {recommended ? (
            <span
              data-recommended-option
              className="inline-flex shrink-0 items-center rounded-full bg-state px-1.5 py-px text-2xs font-semibold leading-snug text-state-foreground"
            >
              Recommended
            </span>
          ) : null}
        </span>
        {description && description !== label ? (
          <span className="text-xs leading-snug text-muted-foreground wrap-anywhere">
            {description}
          </span>
        ) : null}
      </span>
    </button>
  );
}
