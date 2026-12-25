import { BRIEF_PARTS, type HelperBrief } from "@t3tools/shared/helperBrief";
import { ChevronDownIcon, ClipboardListIcon } from "lucide-react";
import { useCallback, useId, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";

import { useFindRevealRef } from "../chat/markdownFindContext";

const DETAILS = BRIEF_PARTS.filter((part) => part !== "Goal");

/** What the Project chat told this helper: the goal always shows, the rest folds. */
export function HelperBriefCard(props: {
  readonly brief: HelperBrief;
  readonly time: string;
  readonly renderText: (text: string) => ReactNode;
}) {
  const { brief, renderText } = props;
  const phone = useMediaQuery("max-sm");
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? !phone;
  const bodyId = useId();
  // Find opens the brief only when it selects a match in the folded part.
  const revealRef = useFindRevealRef(useCallback(() => setChoice(true), []));
  return (
    <section
      aria-label="Brief from Project Chat"
      className="min-w-0 rounded-xl border border-state bg-card px-3.5 pt-2 pb-3.5"
      data-helper-brief
    >
      <header className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <ClipboardListIcon aria-hidden className="size-3.5 shrink-0 text-state-text" />
        <span className="truncate font-semibold text-foreground">Brief from Project Chat</span>
        <span className="shrink-0 tabular-nums">{props.time}</span>
        <Button
          size="icon-xs"
          variant="ghost-muted"
          className="-mr-1.5 ml-auto max-sm:size-11 pointer-coarse:size-11"
          aria-label={open ? "Fold the brief" : "Show the whole brief"}
          aria-expanded={open}
          aria-controls={bodyId}
          data-scroll-anchor-ignore
          onClick={() => setChoice(!open)}
        >
          <ChevronDownIcon className={cn("transition-transform", !open && "-rotate-90")} />
        </Button>
      </header>
      <div className="mt-1 text-sm font-medium" data-thread-find-text="true">
        {renderText(brief.parts.Goal)}
      </div>
      <div
        id={bodyId}
        ref={revealRef}
        hidden={!open}
        className="mt-3 border-t border-border pt-3 text-xs"
      >
        {brief.intro ? (
          <div className="mb-2" data-thread-find-text="true">
            {renderText(brief.intro)}
          </div>
        ) : null}
        <dl className="grid items-baseline grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2.5 gap-y-1.5">
          {DETAILS.map((part) => (
            <div key={part} className="contents">
              <dt className="text-muted-foreground">{part}</dt>
              <dd className="min-w-0" data-thread-find-text="true">
                {renderText(brief.parts[part])}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
