import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ContextMenuItem, EnvironmentId, ThreadId } from "@t3tools/contracts";
import { CheckCircle2Icon, CircleDashedIcon, LoaderCircleIcon } from "lucide-react";
import { memo, useRef, type MouseEvent } from "react";

import { resolveComposerDraftKey, useComposerDraftStore } from "~/composerDraftStore";
import { cn } from "~/lib/utils";
import { useThreadProjection } from "~/state/entities";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useRowTouchGestures } from "~/components/Sidebar.touch";
import { readLocalApi } from "~/localApi";

import {
  currentStep,
  planState,
  selectPlan,
  steerText,
  type LivePlan,
  type LiveStep,
  type PlanState,
} from "./livePlan.logic";

/** The thread's current plan and its state. Stable until the plan or run changes. */
export function useLivePlan(environmentId: EnvironmentId, threadId: ThreadId) {
  const projection = useThreadProjection(scopeThreadRef(environmentId, threadId))?.projection;
  const plans = projection?.plans;
  const runs = projection?.runs;
  const picked = plans ? selectPlan(plans as ReadonlyArray<LivePlan>) : null;
  if (!picked) return null;
  const latest = runs?.reduce<(typeof runs)[number] | undefined>(
    (a, b) => (a === undefined || b.ordinal > a.ordinal ? b : a),
    undefined,
  );
  return { current: picked, state: planState(picked.steps, latest?.status ?? null) };
}

function StepIcon({ status, state }: { status: LiveStep["status"]; state: PlanState }) {
  if (status === "completed")
    return <CheckCircle2Icon className="size-3.5 text-state" aria-hidden />;
  if (status === "running" && state === "active") {
    return <LoaderCircleIcon className="size-3.5 animate-spin text-state" aria-hidden />;
  }
  return <CircleDashedIcon className="size-3.5 text-muted-foreground" aria-hidden />;
}

/** Fills the message box with the steering text. The user sends it as a normal message. */
function steer(environmentId: EnvironmentId, threadId: ThreadId, text: string) {
  const target = scopeThreadRef(environmentId, threadId);
  const drafts = useComposerDraftStore.getState();
  const key = resolveComposerDraftKey(drafts, target);
  const current = key ? (drafts.draftsByThreadKey[key]?.prompt ?? "") : "";
  drafts.setPrompt(target, current ? `${current}\n${text}` : text);
}

type Scope = { readonly environmentId: EnvironmentId; readonly threadId: ThreadId };

const StepRow = memo(function StepRow(props: {
  scope: Scope;
  step: LiveStep;
  index: number;
  state: PlanState;
  menu: boolean;
}) {
  const { step, index, state, scope } = props;
  const steerable = props.menu && step.status !== "completed";
  const rowRef = useRef<HTMLLIElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);

  const openMenu = (position: { x: number; y: number }) => {
    const api = readLocalApi();
    if (!api || !steerable) return;
    const items: ContextMenuItem<"skip" | "next">[] = [
      { id: "skip", label: "Skip this" },
      { id: "next", label: "Do this next" },
    ];
    void api.contextMenu.show(items, position).then((action) => {
      if (action) {
        steer(scope.environmentId, scope.threadId, steerText(action, index, step.text));
      }
    });
  };
  // Touch has no right click: a long press opens the same menu.
  const touch = useRowTouchGestures({
    rowRef,
    revealRef,
    canSwipe: false,
    onLongPress: openMenu,
    onSwipeCommit: () => {},
  });
  const onContextMenu = (event: MouseEvent) => {
    if (!steerable) return;
    event.preventDefault();
    // Android fires this for the long press the touch gesture already handled.
    if (touch.gesture.openedMenuWithin(1000)) return;
    openMenu({ x: event.clientX, y: event.clientY });
  };

  return (
    <li ref={rowRef} {...touch.handlers} onContextMenu={onContextMenu}>
      <div
        // Focus lets the keyboard menu key open the same menu.
        tabIndex={steerable ? 0 : undefined}
        className="flex min-h-7 min-w-0 items-center gap-1.5 rounded-sm text-xs max-sm:min-h-11"
      >
        <StepIcon status={step.status} state={state} />
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                className={cn(
                  // A phone has no hover, so the full text wraps there.
                  "min-w-0 flex-1 truncate max-sm:whitespace-normal",
                  step.status === "running"
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                  step.status === "completed" && "line-through",
                )}
              />
            }
          >
            {step.text}
          </TooltipTrigger>
          <TooltipPopup className="max-w-80">{step.text}</TooltipPopup>
        </Tooltip>
      </div>
    </li>
  );
});

function PlanList(props: { scope: Scope; plan: LivePlan; state: PlanState; menu: boolean }) {
  const { scope, plan, state } = props;
  return (
    <>
      <p className="py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
        Step {currentStep(plan.steps)} of {plan.steps.length}
      </p>
      <ul className="flex flex-col">
        {plan.steps.map((step, index) => (
          <StepRow
            key={step.id}
            scope={scope}
            step={step}
            index={index}
            state={state}
            menu={props.menu}
          />
        ))}
      </ul>
    </>
  );
}

/** The plan's steps. Used by the details panel. */
export function PlanBody(props: Scope) {
  const plan = useLivePlan(props.environmentId, props.threadId);
  if (!plan) return null;
  return (
    <PlanList scope={props} plan={plan.current} state={plan.state} menu={plan.state !== "done"} />
  );
}

/** The plan card in the chat output, one per run. */
export const PlanChatCard = memo(function PlanChatCard(props: Scope & { planId: string }) {
  const projection = useThreadProjection(
    scopeThreadRef(props.environmentId, props.threadId),
  )?.projection;
  const plan = projection?.plans.find((candidate) => candidate.id === props.planId);
  if (plan?.kind !== "todo_list") return null;
  const runStatus = projection?.runs.find((run) => run.id === plan.runId)?.status ?? null;
  const state = planState(plan.steps, runStatus);
  return (
    <section aria-label="Plan" className="rounded-lg border bg-card px-3 py-1.5">
      <PlanList scope={props} plan={plan} state={state} menu={state !== "done"} />
    </section>
  );
});
