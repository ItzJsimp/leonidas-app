import { Button } from "~/components/ui/button";

import { queuedLabel } from "./offlineQueue.logic";
import type { TaskActions } from "./taskBoard.types";

/** Shown while edits wait for the connection. They are sent again on their own, or on request. */
export function TaskOfflineBanner(props: { readonly actions: Pick<TaskActions, "offline"> }) {
  const { count, retrying, retry, discard } = props.actions.offline;
  if (count === 0) return null;
  return (
    <section
      role="status"
      aria-label="Offline changes"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-warning/8 px-3 py-2 text-sm"
    >
      <p className="min-w-0 flex-1 basis-60">
        <span className="font-medium">{queuedLabel(count)}.</span>{" "}
        <span className="text-muted-foreground">
          They are not saved yet. Leonidas tries again every few seconds.
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={retrying} onClick={retry}>
          {retrying ? "Trying…" : "Try again now"}
        </Button>
        <Button size="sm" variant="outline" onClick={discard}>
          Discard changes
        </Button>
      </div>
    </section>
  );
}
