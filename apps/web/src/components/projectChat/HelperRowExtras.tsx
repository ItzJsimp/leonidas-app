import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useId, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";

import { HelperAsk } from "./HelperAsk";
import type { HelperAsk as Ask } from "./useProjectChat";

/** What the Project chat adds to a helper's row: the brief it got, and its open request. */
export function HelperRowExtras(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId | null;
  readonly title: string;
  readonly brief: string;
  readonly ask: Ask | null;
  readonly children: ReactNode;
}) {
  const [briefOpen, setBriefOpen] = useState(false);
  const briefId = useId();
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex min-w-0 items-center gap-1">
        <div className="min-w-0 flex-1">{props.children}</div>
        {props.brief.trim() ? (
          <Button
            size="sm"
            variant="ghost-muted"
            className="max-sm:min-h-11 pointer-coarse:min-h-11"
            aria-label={`Brief for ${props.title}`}
            aria-expanded={briefOpen}
            aria-controls={briefId}
            onClick={() => setBriefOpen((open) => !open)}
          >
            Brief
          </Button>
        ) : null}
      </div>
      {briefOpen ? (
        <div
          id={briefId}
          className="mt-1 max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-border bg-card p-3 text-xs leading-5 sm:ml-10"
        >
          {props.brief}
        </div>
      ) : null}
      {props.ask !== null && props.threadId !== null ? (
        <HelperAsk
          className="mt-1 sm:ml-10"
          environmentId={props.environmentId}
          threadId={props.threadId}
          title={props.title}
          ask={props.ask}
        />
      ) : null}
    </div>
  );
}
