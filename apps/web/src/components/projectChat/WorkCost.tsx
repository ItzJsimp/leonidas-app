import type { ThreadId } from "@t3tools/contracts";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { cn } from "~/lib/utils";
import type { ThreadCosts } from "~/state/threadCosts";

import { costText, helpersShare } from "./helperCost.logic";
import type { WorkHelper } from "./workTab.logic";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/** What the project's work cost so far: the whole, the split, then each chat from most to least. */
export function WorkCost(props: {
  readonly costs: ThreadCosts;
  readonly chatId: ThreadId;
  readonly helpers: ReadonlyArray<WorkHelper>;
  readonly onOpen: (threadId: string) => void;
}) {
  const { costs, chatId } = props;
  const own = costs.costOf(chatId)?.own;
  const total = costText(costs.result?.total);
  if (total === null || own === undefined) {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>No cost yet</EmptyTitle>
          <EmptyDescription>
            The cost of this chat and its helpers shows here after the first reply.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  const helpers = [...new Map(props.helpers.map((helper) => [helper.threadId, helper])).values()];
  const rows = [
    { id: chatId as string, title: "Project Chat", model: "", cost: own },
    ...helpers.flatMap((helper) => {
      const cost = costs.costOf(helper.threadId)?.withHelpers;
      return cost ? [{ id: helper.threadId, title: helper.title, model: helper.model, cost }] : [];
    }),
  ]
    .filter((row) => costText(row.cost) !== null)
    .toSorted((a, b) => (b.cost.usd ?? 0) - (a.cost.usd ?? 0));
  const most = Math.max(...rows.map((row) => row.cost.usd ?? 0));
  const totals = [
    ["All work", total],
    ["This chat", costText(own)],
    ["Helpers", costText(helpersShare(costs.result!.total, own))],
  ].filter(([, text]) => text !== null);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-3 text-xs tabular-nums">
      <dl className="flex flex-col gap-1.5">
        {totals.map(([name, text], index) => (
          <div
            key={name}
            className={cn(
              "flex items-baseline justify-between gap-3",
              index === 0 ? "text-sm font-semibold" : "text-muted-foreground",
            )}
          >
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1.5 text-2xs text-muted-foreground">Estimate from list prices</p>
      <h3 className="mt-5 mb-1 font-sans font-semibold">By chat</h3>
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              disabled={row.id === chatId}
              onClick={() => props.onOpen(row.id)}
              className={cn(
                "-mx-2 block w-[calc(100%+1rem)] rounded-md px-2 py-2 text-left enabled:cursor-pointer enabled:hover:bg-accent/50 max-sm:min-h-11 pointer-coarse:min-h-11",
                FOCUS,
              )}
            >
              <span className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate font-medium">{row.title}</span>
                <span className="shrink-0">{costText(row.cost)}</span>
              </span>
              {row.model ? <span className="block text-muted-foreground">{row.model}</span> : null}
              {row.cost.usd !== null && most > 0 ? (
                <span
                  aria-hidden
                  className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted-foreground/30"
                >
                  <span
                    className="block h-full origin-left rounded-full bg-state"
                    style={{ transform: `scaleX(${row.cost.usd / most})` }}
                  />
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
