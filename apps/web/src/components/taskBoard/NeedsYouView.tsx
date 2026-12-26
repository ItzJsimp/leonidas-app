import type { TaskBoardRequestKind } from "@t3tools/contracts";
import { CircleHelpIcon, EyeIcon, KeyRoundIcon, PlusIcon, ShieldCheckIcon } from "lucide-react";

import { useUrlChoice } from "~/hooks/useUrlState";
import { Button } from "~/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { cn } from "~/lib/utils";
import {
  REQUEST_KINDS,
  REQUEST_KIND_LABEL,
  filterRequests,
  quickAction,
  requestCounts,
  type RequestFilter,
} from "./needsYou.logic";
import { relativeTime, type TaskView } from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";

export const REQUEST_KIND_ICON = {
  approval: ShieldCheckIcon,
  question: CircleHelpIcon,
  review: EyeIcon,
  manual: KeyRoundIcon,
} as const satisfies Record<TaskBoardRequestKind, typeof EyeIcon>;

/** Where a request comes from, for the row's second line. */
function sourceLine(task: TaskView): string {
  const agent = task.claimedAgent?.model ?? task.claimedBy;
  return [task.project, agent ? `Agent: ${agent}` : null].filter(Boolean).join(" · ");
}

function NeedsYouEmpty(props: { readonly onCreate: () => void; readonly canCreate: boolean }) {
  return (
    <Empty className="my-auto">
      <div aria-hidden className="flex items-center gap-2">
        {REQUEST_KINDS.map((kind) => {
          const Icon = REQUEST_KIND_ICON[kind];
          return (
            <span
              key={kind}
              className="flex size-9 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground"
            >
              <Icon className="size-4" />
            </span>
          );
        })}
      </div>
      <EmptyHeader>
        <EmptyTitle>Nothing needs you</EmptyTitle>
        <EmptyDescription>
          Agents ask here when they need an approval, an answer, a review or a step from you.
        </EmptyDescription>
      </EmptyHeader>
      <Button size="sm" onClick={props.onCreate} disabled={!props.canCreate}>
        <PlusIcon aria-hidden />
        New task
      </Button>
    </Empty>
  );
}

/** The Needs you tab: every open request, the one waiting longest first. */
export function NeedsYouView(props: {
  readonly requests: ReadonlyArray<TaskView>;
  readonly now: number;
  readonly actions: TaskActions;
  readonly selectedId: string | null;
  readonly onSelect: (task: TaskView) => void;
  readonly onCreate: () => void;
  readonly canCreate: boolean;
}) {
  const { requests, now, actions, selectedId, onSelect } = props;
  const [filter, setFilter] = useUrlChoice<RequestFilter>(
    "request",
    ["all", ...REQUEST_KINDS],
    "all",
  );
  const counts = requestCounts(requests);
  // A filter whose requests are all answered falls back to All, so the list never looks empty.
  const active: RequestFilter = counts[filter] === 0 ? "all" : filter;
  const rows = filterRequests(requests, active);

  if (requests.length === 0) {
    return <NeedsYouEmpty onCreate={props.onCreate} canCreate={props.canCreate} />;
  }

  const chips: ReadonlyArray<{ readonly filter: RequestFilter; readonly label: string }> = [
    { filter: "all", label: "All" },
    ...REQUEST_KINDS.filter((kind) => counts[kind] > 0).map((kind) => ({
      filter: kind,
      label: REQUEST_KIND_LABEL[kind],
    })),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border px-4 py-2">
        {chips.map((chip) => (
          <button
            key={chip.filter}
            type="button"
            aria-pressed={active === chip.filter}
            onClick={() => setFilter(chip.filter)}
            className={cn(
              "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-xs outline-none transition-colors duration-150 pointer-coarse:h-11 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active === chip.filter
                ? "border-foreground/40 bg-muted font-medium text-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {chip.label}
            <span className="tabular-nums">{counts[chip.filter]}</span>
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">Oldest first</span>
      </div>
      <ul aria-label="Requests" className="min-h-0 flex-1 overflow-y-auto">
        {rows.map((task) => {
          const kind = task.request!;
          const Icon = REQUEST_KIND_ICON[kind];
          const action = quickAction(task);
          const busy = actions.isBusy(task.id);
          return (
            <li
              key={task.id}
              className={cn(
                "flex items-center gap-3 border-b border-border px-4 py-2.5",
                selectedId === task.id && "bg-muted/50",
              )}
            >
              <span className="flex w-4 shrink-0 items-center gap-2 text-xs text-muted-foreground @2xl/tasks:w-28">
                <Icon aria-hidden className="size-4 shrink-0" />
                <span className="hidden truncate @2xl/tasks:inline">
                  {REQUEST_KIND_LABEL[kind]}
                </span>
              </span>
              <button
                type="button"
                onClick={() => onSelect(task)}
                className="min-w-0 flex-1 cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <span className="line-clamp-2 text-sm font-medium">{task.title}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {sourceLine(task)}
                </span>
              </button>
              <span className="hidden shrink-0 text-xs text-muted-foreground tabular-nums sm:block">
                {relativeTime(task.updatedAt, now)}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={busy || !actions.canEdit}
                onClick={() => {
                  if (action.answer) void actions.answerRequest(task, action.answer);
                  else onSelect(task);
                }}
              >
                {action.label}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
