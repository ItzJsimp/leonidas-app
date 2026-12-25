import type { ThreadId } from "@t3tools/contracts";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import type { ThreadCosts } from "~/state/threadCosts";

import { costText } from "./helperCost.logic";
import type { WorkHelper } from "./workTab.logic";

const ROW =
  "flex min-h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm max-sm:min-h-11 pointer-coarse:min-h-11";
const BUTTON =
  "cursor-pointer outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none";
const ROWS_SHOWN = 6;

/** What the project's work cost so far. It opens to each chat, from most to least. */
export function WorkCostSection(props: {
  readonly costs: ThreadCosts;
  readonly chatId: ThreadId;
  readonly helpers: ReadonlyArray<WorkHelper>;
  readonly onOpen: (threadId: string) => void;
}) {
  const { costs, chatId } = props;
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const own = costs.costOf(chatId)?.own;
  const total = costText(costs.result?.total);
  if (total === null || total === "cost unknown" || own === undefined) return null;
  const helpers = [...new Map(props.helpers.map((helper) => [helper.threadId, helper])).values()];
  const rows = [
    { id: chatId as string, title: "Project Chat", cost: own },
    ...helpers.flatMap((helper) => {
      const cost = costs.costOf(helper.threadId)?.withHelpers;
      return cost ? [{ id: helper.threadId, title: helper.title, cost }] : [];
    }),
  ]
    .filter((row) => costText(row.cost) !== null)
    .toSorted((a, b) => (b.cost.usd ?? 0) - (a.cost.usd ?? 0));
  const shown = all ? rows : rows.slice(0, ROWS_SHOWN);
  return (
    <section
      aria-label="Cost"
      className="flex max-h-1/2 shrink-0 flex-col border-t border-border px-2 py-2 tabular-nums"
    >
      <h3 className="font-sans">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className={cn(ROW, BUTTON, "font-sans font-semibold")}
              />
            }
          >
            <ChevronRightIcon
              aria-hidden
              className={cn("size-3.5 shrink-0 text-muted-foreground", open && "rotate-90")}
            />
            <span className="flex-1">Cost</span>
            {total}
          </TooltipTrigger>
          <TooltipPopup side="left">Estimate from list prices</TooltipPopup>
        </Tooltip>
      </h3>
      {open ? (
        <ul className="min-h-0 overflow-y-auto overscroll-y-contain pl-5.5">
          {shown.map((row) => {
            const content = (
              <>
                <span className="min-w-0 flex-1 truncate">{row.title}</span>
                <span className="shrink-0">{costText(row.cost)}</span>
              </>
            );
            return (
              <li key={row.id}>
                {row.id === chatId ? (
                  <div className={cn(ROW, "pr-7.5")}>{content}</div>
                ) : (
                  <button
                    type="button"
                    onClick={() => props.onOpen(row.id)}
                    className={cn(ROW, BUTTON)}
                  >
                    {content}
                    <ChevronRightIcon
                      aria-hidden
                      className="size-3.5 shrink-0 text-muted-foreground"
                    />
                  </button>
                )}
              </li>
            );
          })}
          {shown.length < rows.length ? (
            <li>
              <Button
                size="sm"
                variant="ghost-muted"
                className="max-sm:min-h-11 pointer-coarse:min-h-11"
                onClick={() => setAll(true)}
              >
                Show more
              </Button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </section>
  );
}
