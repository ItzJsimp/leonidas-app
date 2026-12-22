import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import {
  CheckCircle2Icon,
  ChevronRightIcon,
  CircleIcon,
  ListTodoIcon,
  LoaderCircleIcon,
  MoreHorizontalIcon,
} from "lucide-react";
import { memo, useEffect, useId, useState } from "react";

import { resolveComposerDraftKey, useComposerDraftStore } from "~/composerDraftStore";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { workspaceScopeInput } from "~/components/workspace/aiosWorkspace.logic";
import { activeWorkspaceId } from "~/components/workspace/aiosWorkspaceStore";
import { useThreadProjection } from "~/state/entities";
import { taskBoardCardCreate } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "~/components/ui/sheet";
import { toastManager } from "~/components/ui/toast";

import { ComposerBanner } from "./ComposerBanner";
import {
  attributeToSteps,
  formatElapsed,
  gateTree,
  planCardBody,
  planState,
  SAVE_AS_TASK_MIN_STEPS,
  selectPlans,
  steerText,
  stepLine,
  type LivePlan,
  type LiveStep,
  type PlanState,
} from "./livePlan.logic";
import { barShows } from "./taskBar.logic";
import { useLinkedTask } from "./useLinkedTask";

const ACTIVITY_TYPES = new Set([
  "command_execution",
  "file_change",
  "dynamic_tool",
  "file_search",
  "web_search",
  "subagent",
]);

interface Activity {
  readonly id: string;
  readonly at: string;
  readonly label: string;
  readonly childThreadId: ThreadId | null;
}

/** The thread's current plan, its older plans and its state. Stable until the plan or run changes. */
export function useLivePlan(environmentId: EnvironmentId, threadId: ThreadId) {
  const projection = useThreadProjection(scopeThreadRef(environmentId, threadId))?.projection;
  const plans = projection?.plans;
  const runs = projection?.runs;
  const picked = plans ? selectPlans(plans as ReadonlyArray<LivePlan>) : null;
  if (!picked) return null;
  const latest = runs?.reduce<(typeof runs)[number] | undefined>(
    (a, b) => (a === undefined || b.ordinal > a.ordinal ? b : a),
    undefined,
  );
  const state = planState(picked.current.steps, latest?.status ?? null);
  return { ...picked, state, line: stepLine(picked.current.steps, state) };
}

function useStepActivity(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  steps: ReadonlyArray<LiveStep>,
) {
  const items = useThreadProjection(scopeThreadRef(environmentId, threadId))?.projection?.turnItems;
  const rows: Activity[] = (items ?? [])
    .filter((item) => ACTIVITY_TYPES.has(item.type))
    .map((item) => ({
      id: item.id,
      at: DateTime.formatIso(item.startedAt ?? item.updatedAt),
      label: item.title?.trim() || item.type.replaceAll("_", " "),
      childThreadId: item.type === "subagent" ? item.childThreadId : null,
    }));
  return attributeToSteps(steps, rows);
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
  return <CircleIcon className="size-3.5 text-muted-foreground" aria-hidden />;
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

// One shared empty list, so memoized rows without activity keep stable props.
const NO_ACTIVITY: ReadonlyArray<Activity> = [];

const StepRow = memo(function StepRow(props: {
  scope: Scope;
  steps: ReadonlyArray<LiveStep>;
  step: LiveStep;
  index: number;
  state: PlanState;
  activity: ReadonlyArray<Activity>;
  now: number;
  menu: boolean;
}) {
  const { step, index, state, activity, scope } = props;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const status = stepStatusText(step, state, props.now);
  const expandable = activity.length > 0;
  return (
    <li>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={expandable ? open : undefined}
          aria-controls={expandable ? panelId : undefined}
          disabled={!expandable}
          onClick={() => setOpen(!open)}
          className="flex min-h-7 min-w-0 flex-1 items-center gap-1.5 rounded-sm text-start text-xs transition-colors hover:bg-accent/40 max-sm:min-h-11"
        >
          <StepIcon status={step.status} state={state} />
          <span
            className={cn(
              "min-w-0 flex-1 truncate",
              step.status === "running" ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            {step.text}
          </span>
          {status ? (
            <span className="shrink-0 text-2xs tabular-nums text-muted-foreground">{status}</span>
          ) : null}
          {expandable ? (
            <ChevronRightIcon
              className={cn("size-3 shrink-0 text-muted-foreground", open && "rotate-90")}
              aria-hidden
            />
          ) : null}
        </button>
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
      {open && expandable ? (
        <ul id={panelId} className="ms-5 mb-1 flex flex-col gap-0.5 border-s ps-2">
          {activity.map((row) => (
            <li key={row.id} className="min-w-0 text-2xs text-muted-foreground">
              <span className="block truncate">{row.label}</span>
              {row.childThreadId ? (
                <ChildPlan scope={{ ...scope, threadId: row.childThreadId }} />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
});

/** A subagent's own plan, read from its thread, shown under the step that started it. */
function ChildPlan({ scope }: { scope: Scope }) {
  const plan = useLivePlan(scope.environmentId, scope.threadId);
  if (!plan) return null;
  return (
    <ul className="ms-2 mt-0.5 flex flex-col gap-0.5">
      {plan.current.steps.map((step) => (
        <li key={step.id} className="flex items-center gap-1.5 text-2xs">
          <StepIcon status={step.status} state={plan.state} />
          <span className="min-w-0 truncate">{step.text}</span>
        </li>
      ))}
    </ul>
  );
}

function SaveAsTask({ scope, steps }: { scope: Scope; steps: ReadonlyArray<LiveStep> }) {
  const { member } = useLinkedTask(scope.environmentId, scope.threadId, false);
  const run = useAtomCommand(taskBoardCardCreate, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  if (steps.length < SAVE_AS_TASK_MIN_STEPS || !member) return null;
  const save = async () => {
    setBusy(true);
    const result = await run({
      environmentId: scope.environmentId,
      input: {
        ...workspaceScopeInput(activeWorkspaceId(scope.environmentId)),
        title: `Plan: ${steps[0]!.text}`.slice(0, 256),
        description: planCardBody(steps),
        actor: member,
        createdByThreadId: scope.threadId,
      },
    });
    setBusy(false);
    toastManager.add(
      result._tag === "Success"
        ? { type: "success", title: "Task saved" }
        : { type: "error", title: "Could not save the task", description: "Please try again." },
    );
  };
  return (
    <Button
      variant="outline"
      size="xs"
      className="mt-2 max-sm:h-11"
      disabled={busy}
      onClick={() => void save()}
    >
      Save as task
    </Button>
  );
}

function PlanList(props: { scope: Scope; plan: LivePlan; state: PlanState; menu: boolean }) {
  const { scope, plan, state } = props;
  const { task } = useLinkedTask(scope.environmentId, scope.threadId, false);
  const activity = useStepActivity(scope.environmentId, scope.threadId, plan.steps);
  const now = useNow(state === "active" && plan.steps.some((step) => step.status === "running"));
  const gates = task?.gates ?? [];
  const row = (step: LiveStep) => (
    <StepRow
      key={step.id}
      scope={scope}
      steps={plan.steps}
      step={step}
      index={plan.steps.indexOf(step)}
      state={state}
      activity={activity.get(step.id) ?? NO_ACTIVITY}
      now={now}
      menu={props.menu}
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

function OlderPlans({ scope, older }: { scope: Scope; older: ReadonlyArray<LivePlan> }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (older.length === 0) return null;
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="flex min-h-7 items-center gap-1 text-xs text-muted-foreground max-sm:min-h-11"
      >
        <ChevronRightIcon className={cn("size-3", open && "rotate-90")} aria-hidden />
        Earlier plans ({older.length})
      </button>
      {open ? (
        <div id={panelId} className="flex flex-col gap-2">
          {older.map((plan) => (
            <PlanList key={plan.id} scope={scope} plan={plan} state="stopped" menu={false} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The plan body: steps, older plans, save action. Used by the details panel and the composer card. */
export function PlanBody(props: Scope) {
  const plan = useLivePlan(props.environmentId, props.threadId);
  if (!plan) return null;
  return (
    <div>
      <PlanList scope={props} plan={plan.current} state={plan.state} menu={plan.state !== "done"} />
      <SaveAsTask scope={props} steps={plan.current.steps} />
      <OlderPlans scope={props} older={plan.older} />
    </div>
  );
}

/** The step line for a linked card's bar. Null with no plan. */
export function usePlanLine(environmentId: EnvironmentId, threadId: ThreadId): string | null {
  return useLivePlan(environmentId, threadId)?.line ?? null;
}

/**
 * The composer bar for a chat with a plan and no linked card: one live line. A click opens the
 * plan above the composer. A phone opens it as a bottom sheet.
 */
export function PlanBar(props: Scope) {
  const plan = useLivePlan(props.environmentId, props.threadId);
  const { task } = useLinkedTask(props.environmentId, props.threadId, false);
  const phone = useMediaQuery("max-sm");
  const [open, setOpen] = useState(false);
  const panelId = useId();
  if (!plan || (task && barShows(task.status, false))) return null;
  const toggle = (
    <ComposerBanner.Row
      className="transition-colors hover:bg-accent/40 max-sm:min-h-11"
      render={
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        />
      }
    >
      <ComposerBanner.Icon>
        <ListTodoIcon className="text-state" />
      </ComposerBanner.Icon>
      <ComposerBanner.Content>
        <span
          role="status"
          aria-live="polite"
          className="min-w-0 truncate font-medium text-foreground"
        >
          {plan.line}
        </span>
      </ComposerBanner.Content>
      <ComposerBanner.Actions>
        <ComposerBanner.ToggleIcon expanded={open} />
      </ComposerBanner.Actions>
    </ComposerBanner.Row>
  );
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root role="region" aria-label="Plan">
        {toggle}
        {open && !phone ? (
          <ComposerBanner.Body id={panelId} className="pt-0.5 pe-1 pb-1">
            <PlanBody {...props} />
          </ComposerBanner.Body>
        ) : null}
      </ComposerBanner.Root>
      {phone ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetPopup side="bottom" id={panelId}>
            <SheetHeader>
              <SheetTitle>Plan</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto px-4 pb-4">
              <PlanBody {...props} />
            </div>
          </SheetPopup>
        </Sheet>
      ) : null}
    </ComposerBanner.Attachment>
  );
}
