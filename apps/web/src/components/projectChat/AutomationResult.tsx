import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

/** What one automation run found: its row, which opens the run, and the report under it. */
export function AutomationResult(props: {
  readonly row: ReactNode;
  /** Null for a failed run, which is one line: the row says so. */
  readonly report: string | null;
  readonly renderText: (text: string) => ReactNode;
}) {
  const { report } = props;
  const [open, setOpen] = useState(false);
  // A long report starts folded, so one run does not fill the chat.
  const long = report !== null && (report.length > 500 || report.split("\n").length > 8);
  return (
    <section
      aria-label="Automation result"
      className="min-w-0 rounded-xl bg-card p-1.5"
      data-automation-result
    >
      {props.row}
      {report !== null ? (
        <div className="px-2 pt-1 pb-1.5">
          <div className={cn("min-w-0", long && !open && "max-h-36 overflow-hidden")}>
            {props.renderText(report)}
          </div>
          {long ? (
            <Button
              size="xs"
              variant="ghost-muted"
              className="mt-1 -ml-2 max-sm:min-h-11 pointer-coarse:min-h-11"
              aria-expanded={open}
              data-scroll-anchor-ignore
              onClick={() => setOpen(!open)}
            >
              {open ? "Show less" : "Show more"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
