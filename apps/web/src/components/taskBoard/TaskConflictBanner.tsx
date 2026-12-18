import type { TaskBoardTask } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";

import type { TaskActions } from "./taskBoard.types";
import { canReapply, conflictRows } from "./taskConflict.logic";

/**
 * Shown when the server refused an edit because the card changed after the user last saw it. It
 * lines the user's value up against the card now and lets them keep either one.
 */
export function TaskConflictBanner(props: {
  readonly tasks: ReadonlyArray<TaskBoardTask>;
  readonly actions: Pick<TaskActions, "conflict" | "resolveConflict">;
}) {
  const { conflict, resolveConflict } = props.actions;
  if (conflict === null) return null;
  const current = props.tasks.find((task) => task.id === conflict.task.id) ?? conflict.task;
  const rows = conflictRows(conflict.patch, current);
  return (
    <section
      role="alert"
      aria-label="Edit conflict"
      className="flex flex-col gap-2 border-b border-border bg-warning/8 px-3 py-2 text-sm"
    >
      <p className="font-medium">
        “{current.title}” changed while you were editing. Your change was not saved.
      </p>
      {rows.length > 0 ? (
        <dl className="grid grid-cols-[auto_1fr_1fr] gap-x-4 gap-y-1 text-xs max-sm:grid-cols-1">
          <dt className="sr-only">Field</dt>
          {rows.map((row) => (
            <div key={row.label} className="contents max-sm:flex max-sm:flex-col">
              <dt className="font-medium text-muted-foreground">{row.label}</dt>
              <dd>
                <span className="text-muted-foreground">You: </span>
                {row.mine}
              </dd>
              <dd>
                <span className="text-muted-foreground">Now: </span>
                {row.now}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-xs text-muted-foreground">The card already holds your values.</p>
      )}
      <div className="flex flex-wrap gap-2">
        {canReapply(conflict.patch) ? (
          <Button size="sm" onClick={() => resolveConflict(true)}>
            Save my change
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={() => resolveConflict(false)}>
          Keep the current card
        </Button>
      </div>
    </section>
  );
}
