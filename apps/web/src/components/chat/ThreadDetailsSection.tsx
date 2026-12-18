import { ChevronDownIcon, ChevronRightIcon, GripVerticalIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../../lib/utils";
import { useDetailsSectionFrame } from "./DetailsPanelSections";

export function ThreadDetailsSection({
  headingId,
  title,
  actions,
  separated = true,
  showHeading = true,
  children,
  ...props
}: Omit<ComponentProps<"section">, "className" | "style" | "title" | "aria-labelledby"> & {
  headingId: string;
  title: ReactNode;
  actions?: ReactNode;
  separated?: boolean;
  showHeading?: boolean;
}) {
  // Inside the panel list, the heading folds the section and a grip moves it.
  const frame = useDetailsSectionFrame();
  const label = typeof title === "string" ? title : headingId;
  if (frame !== null && showHeading) {
    const Chevron = frame.folded ? ChevronRightIcon : ChevronDownIcon;
    return (
      <section
        {...props}
        aria-labelledby={headingId}
        className={cn(
          "group/section px-2 pt-2 pb-2.5",
          separated && "border-t border-border/65",
          frame.folded && "pb-2",
        )}
      >
        <div className="flex min-h-6 min-w-0 items-center justify-between gap-1 pl-0.5 pr-2.5">
          <button
            type="button"
            ref={frame.drag?.setActivatorNodeRef}
            {...frame.drag?.attributes}
            {...frame.drag?.listeners}
            aria-label={`Move ${label}`}
            aria-roledescription="sortable section"
            className="flex size-5 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity group-hover/section:opacity-60 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <GripVerticalIcon aria-hidden className="size-3" />
          </button>
          <h3 id={headingId} className="min-w-0 flex-1">
            <button
              type="button"
              aria-expanded={!frame.folded}
              onClick={frame.toggle}
              className="flex w-full min-w-0 items-center gap-1 rounded text-left text-xs font-medium text-foreground select-none hover:text-foreground/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            >
              <span className="min-w-0 truncate">{title}</span>
              <Chevron aria-hidden className="size-3 shrink-0 text-muted-foreground" />
            </button>
          </h3>
          {actions && !frame.folded ? (
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
          ) : null}
        </div>
        {frame.folded ? null : <div className="mt-1">{children}</div>}
      </section>
    );
  }
  return (
    <section
      {...props}
      aria-labelledby={showHeading ? headingId : undefined}
      aria-label={showHeading || typeof title !== "string" ? undefined : title}
      className={cn("px-2 pt-2 pb-2.5", separated && "border-t border-border/65")}
    >
      <div
        className={cn(
          "mb-1 flex min-h-6 min-w-0 items-center justify-between gap-2 px-2.5",
          !showHeading && "hidden",
        )}
      >
        <h3
          id={headingId}
          className="min-w-0 truncate text-2xs font-medium text-muted-foreground select-none"
        >
          {title}
        </h3>
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}
