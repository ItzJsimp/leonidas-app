import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import {
  CheckCircle2Icon,
  ChevronRightIcon,
  CircleDashedIcon,
  LoaderCircleIcon,
  MoreHorizontalIcon,
} from "lucide-react";
import { memo, useEffect, useId, useState } from "react";

import { resolveComposerDraftKey, useComposerDraftStore } from "~/composerDraftStore";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { useThreadProjection } from "~/state/entities";
import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";

import {
  formatElapsed,
  gateTree,
  planState,
  reasoningTail,
  selectPlan,
  steerText,
  stepLine,
  type LivePlan,
  type LiveStep,
  type PlanState,
} from "./livePlan.logic";
import { useLinkedTask } from "./useLinkedTask";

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
  const state = planState(picked.steps, latest?.status ?? null);
  return { current: picked, state, line: stepLine(picked.steps, state) };
}

/** The newest reasoning the model wrote since the running step started. */
function useStepReasoning(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  since: string | undefined,
): string | undefined {
  const items = useThreadProjection(scopeThreadRef(environmentId, threadId))?.projection?.turnItems;
  if (since === undefined) return undefined;
  const from = Date.parse(since);
  // Newest first, so a long thread stops at the first match.
  const found = items?.findLast(
    (item) =>
      item.type === "reasoning" &&
      item.text.trim() !== "" &&
      DateTime.toEpochMillis(item.startedAt ?? item.updatedAt) >= from,
  );
  return found?.type === "reasoning" ? found.text : undefined;
}

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function StepIcon({ status, state }: { status: LiveStep["status"]; state: PlanState }) {
  if (status === "completed")
    return <CheckCircle2Icon className="size-3.5 text-state" aria-hidden />;
  if (status === "running" && state === "active") {
    return <LoaderCircleIcon className="size-3.5 animate-spin text-state" aria-hidden />;
  }
  return <CircleDashedIcon className="size-3.5 text-muted-foreground" aria-hidden />;
}

function stepStatusText(step: LiveStep, state: PlanState, now: number): string | null {
  if (step.status === "completed") {
    return step.durationMs === undefined ? null : formatElapsed(step.durationMs);
  }
  if (step.status !== "running") return null;
  if (state === "waiting") return "Waiting";
  if (state === "stopped") return "Stopped";
  return step.durationAnchorAt ? formatElapsed(now - Date.parse(step.durationAnchorAt)) : null;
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
  now: number;
  menu: boolean;
  reasoning: string | undefined;
}) {
  const { step, index, state, scope } = props;
  const status = stepStatusText(step, state, props.now);
  return (
    <li>
      <div className="flex items-center gap-1">
        <div className="flex min-h-7 min-w-0 flex-1 items-center gap-1.5 text-xs max-sm:min-h-11">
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
          {status ? (
            <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{status}</span>
          ) : null}
        </div>
        {props.menu && step.status !== "completed" ? (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  size="icon-xs"
                  variant="ghost"
                  className="max-sm:size-11"
                  aria-label={`Step ${index + 1} actions`}
                />
              }
            >
              <MoreHorizontalIcon className="size-3.5" />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem
                onClick={() =>
                  steer(scope.environmentId, scope.threadId, steerText("skip", index, step.text))
                }
              >
                Skip this
              </MenuItem>
              <MenuItem
                onClick={() =>
                  steer(scope.environmentId, scope.threadId, steerText("next", index, step.text))
                }
              >
                Do this next
              </MenuItem>
            </MenuPopup>
          </Menu>
        ) : null}
      </div>
      {props.reasoning ? <Reasoning text={props.reasoning} /> : null}
    </li>
  );
});

function Reasoning({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const { tail, clipped } = reasoningTail(text);
  return (
    <div className="ms-5 mb-1 border-s ps-2 text-2xs text-muted-foreground">
      <p className={cn("whitespace-pre-wrap break-words", open && "max-h-48 overflow-y-auto")}>
        {open ? text.trim() : tail}
      </p>
      {clipped ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="min-h-6 text-state-text max-sm:min-h-11"
        >
          {open ? "Show less" : "Show all thinking"}
        </button>
      ) : null}
    </div>
  );
}

function PlanList(props: { scope: Scope; plan: LivePlan; state: PlanState; menu: boolean }) {
  const { scope, plan, state } = props;
  const { task } = useLinkedTask(scope.environmentId, scope.threadId, false);
  const running = plan.steps.find((step) => step.status === "running");
  const reasoning = useStepReasoning(
    scope.environmentId,
    scope.threadId,
    state === "active" ? running?.durationAnchorAt : undefined,
  );
  const now = useNow(state === "active" && plan.steps.some((step) => step.status === "running"));
  const gates = task?.gates ?? [];
  const row = (step: LiveStep) => (
    <StepRow
      key={step.id}
      scope={scope}
      step={step}
      index={plan.steps.indexOf(step)}
      state={state}
      now={now}
      menu={props.menu}
      reasoning={step === running ? reasoning : undefined}
    />
  );
  return gates.length === 0 ? (
    <ul className="flex flex-col">{plan.steps.map(row)}</ul>
  ) : (
    <ul className="flex flex-col gap-1">
      {gateTree(gates, plan.steps).map(({ gate, steps }) => (
        <li key={gate.item}>
          <p
            className={cn(
              "text-xs",
              gate.done ? "text-muted-foreground line-through" : "font-medium",
            )}
          >
            {gate.text}
          </p>
          <ul className="ms-3 flex flex-col">
            {steps.map((step) => row(plan.steps.find((s) => s.id === step.id)!))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** The plan's steps. Used by the details panel and the pinned card. */
export function PlanBody(props: Scope) {
  const plan = useLivePlan(props.environmentId, props.threadId);
  if (!plan) return null;
  return (
    <PlanList scope={props} plan={plan.current} state={plan.state} menu={plan.state !== "done"} />
  );
}

/**
 * The plan pinned at the top of the thread. Open while the agent works on a wide screen, one line
 * on a phone or when the plan is done. The user's own toggle wins.
 */
export function PlanCard(props: Scope) {
  const plan = useLivePlan(props.environmentId, props.threadId);
  const phone = useMediaQuery("max-sm");
  const [choice, setChoice] = useState<boolean | null>(null);
  const panelId = useId();
  if (!plan) return null;
  const { steps } = plan.current;
  const open = choice ?? (!phone && plan.state !== "done");
  const current =
    steps.find((step) => step.status === "running") ??
    steps.find((step) => step.status === "pending");
  return (
    <section
      aria-label="Plan"
      className="relative z-10 mx-auto w-full max-w-(--chat-content-max-width) px-3 pt-2 sm:px-5"
    >
      <div className="rounded-lg border bg-card">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setChoice(!open)}
          className="flex min-h-8 w-full items-center gap-1.5 rounded-lg px-3 text-start text-xs transition-colors hover:bg-accent/40 max-sm:min-h-11"
        >
          <StepIcon status={current?.status ?? "completed"} state={plan.state} />
          <span role="status" aria-live="polite" className="min-w-0 flex-1 truncate font-medium">
            {plan.line}
          </span>
          <ChevronRightIcon
            className={cn("size-3 shrink-0 text-muted-foreground", open && "rotate-90")}
            aria-hidden
          />
        </button>
        {open ? (
          <div id={panelId} className="max-h-[40dvh] overflow-y-auto border-t px-3 py-1.5">
            <PlanBody {...props} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
