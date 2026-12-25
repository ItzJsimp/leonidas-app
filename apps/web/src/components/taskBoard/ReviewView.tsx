import type { EnvironmentId, TaskBoardDailyReview, TaskBoardTask } from "@t3tools/contracts";
import { dailyReviewDigest } from "@t3tools/shared/dailyReview";
import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { CheckIcon, ChevronRightIcon, RotateCcwIcon, Undo2Icon } from "lucide-react";
import { memo, useEffect, useRef, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { toastManager } from "~/components/ui/toast";
import { localDay, shortDay } from "~/components/windows/today/today.logic";
import { useStableCallback } from "~/hooks/useStableCallback";
import { useVisibleInterval } from "~/hooks/useVisibleInterval";
import { cn } from "~/lib/utils";
import { formatEnvironmentQueryError } from "~/state/query";
import { taskBoardDailyReviewQuery, taskBoardProofReopen } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  approveMove,
  keepReview,
  openReviewDay,
  reviewMeta,
  reviewTaskView,
  sendBackMove,
} from "./reviewView.logic";
import type { TaskActions } from "./taskBoard.types";
import { TaskSkeleton } from "./TaskSkeleton";

interface ReviewRead {
  readonly review: TaskBoardDailyReview | null;
  readonly error: string | null;
}

const NO_READ: ReviewRead = { review: null, error: null };
const NO_READ_ATOM = Atom.make(NO_READ);

type ReviewQuery = Atom.Atom<AsyncResult.AsyncResult<TaskBoardDailyReview, unknown>>;

const readAtoms = new WeakMap<ReviewQuery, Atom.Atom<ReviewRead>>();

/** The query narrowed to what the view draws, so a refetch with nothing new renders nothing. */
function reviewReadAtom(query: ReviewQuery): Atom.Atom<ReviewRead> {
  const cached = readAtoms.get(query);
  if (cached) return cached;
  const atom = Atom.make((get): ReviewRead => {
    const result = get(query);
    const previous = Option.getOrNull(get.self<ReviewRead>());
    const data = Option.getOrNull(AsyncResult.value(result));
    const review = data ? keepReview(previous?.review ?? null, data) : null;
    const error = result._tag === "Failure" ? formatEnvironmentQueryError(result.cause) : null;
    return previous && previous.review === review && previous.error === error
      ? previous
      : { review, error };
  });
  readAtoms.set(query, atom);
  return atom;
}

const NO_QUERY_ATOM = Atom.make(AsyncResult.initial<TaskBoardDailyReview, never>(false));

const readStored = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export interface ReviewViewProps {
  readonly environmentId: EnvironmentId | null;
  readonly workspaceId: string | undefined;
  /** False until the workspace is known, so no day is recorded against the wrong one. */
  readonly ready: boolean;
  readonly member: string;
  /** Changes when the board's review or done cards change; the view then reads again. */
  readonly revision: string;
  readonly actions: TaskActions;
  /** Project names by slug, as JSON: a string stays equal across board reads. */
  readonly projectNames: string;
  readonly selectedId: string | null;
  readonly onOpen: (taskId: string) => void;
  readonly onChanged: () => void;
  readonly onShowAll: () => void;
}

/**
 * The Daily review in the Tasks tab: cards that need eyes with Approve and Send back, then what
 * proof closed since the last review day with Reopen.
 */
export function ReviewView(props: ReviewViewProps) {
  const { actions, onOpen } = props;
  const onApprove = useStableCallback((task: TaskBoardTask) => {
    const view = reviewTaskView(task);
    const move = approveMove(view);
    if (move.kind === "status") actions.setStatus(view, move.status);
    else if (move.kind === "answer") void actions.answerRequest(view, move.answer);
    else onOpen(task.id);
  });
  const onSendBack = useStableCallback((task: TaskBoardTask) => {
    const view = reviewTaskView(task);
    const move = sendBackMove(view);
    if (move.kind === "sendBack") actions.sendBack(view, move.note);
    else void actions.answerRequest(view, move.answer);
  });
  // `actions` is a new object on most board reads. Only what the rows draw goes further down.
  return (
    <ReviewBatch
      environmentId={props.environmentId}
      workspaceId={props.workspaceId}
      ready={props.ready}
      member={props.member}
      revision={props.revision}
      projectNames={props.projectNames}
      onApprove={onApprove}
      onSendBack={onSendBack}
      isBusy={actions.isBusy}
      canEdit={actions.canEdit}
      selectedId={props.selectedId}
      onOpen={onOpen}
      onChanged={props.onChanged}
      onShowAll={props.onShowAll}
    />
  );
}

type BatchProps = Omit<ReviewViewProps, "actions"> & {
  readonly onApprove: (task: TaskBoardTask) => void;
  readonly onSendBack: (task: TaskBoardTask) => void;
  readonly isBusy: TaskActions["isBusy"];
  readonly canEdit: boolean;
};

const ReviewBatch = memo(function ReviewBatch(props: BatchProps) {
  const { environmentId, workspaceId, ready, revision, selectedId, onApprove, onSendBack } = props;

  const [today, setToday] = useState(() => localDay(Date.now()));
  // A window left open past midnight starts the next batch.
  useVisibleInterval(() => setToday(localDay(Date.now())), 60_000);
  const storageKey = `t3code:tasks:daily-review:v1:${environmentId}:${workspaceId ?? ""}`;
  const day = openReviewDay(readStored(storageKey), today);
  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(day));
    } catch {
      // A full or blocked store only means the next open shows the batch as a first review.
    }
  }, [day, ready, storageKey]);

  const query =
    ready && environmentId
      ? taskBoardDailyReviewQuery({
          environmentId,
          input: {
            ...(workspaceId ? { workspaceId } : {}),
            today: day.day,
            ...(day.since ? { lastReviewDay: day.since } : {}),
          },
        })
      : null;
  const projects = JSON.parse(props.projectNames) as Readonly<Record<string, string>>;
  const meta = (task: TaskBoardTask) => reviewMeta(task, projects[task.projectSlug ?? ""]);
  const { review, error } = useAtomValue(query ? reviewReadAtom(query) : NO_READ_ATOM);
  const refresh = useAtomRefresh(query ?? NO_QUERY_ATOM);

  const seenRevision = useRef(revision);
  useEffect(() => {
    if (seenRevision.current === revision) return;
    seenRevision.current = revision;
    refresh();
  }, [refresh, revision]);

  const reopen = useAtomCommand(taskBoardProofReopen, { reportFailure: false });
  const [reopening, setReopening] = useState<ReadonlySet<string>>(() => new Set());
  const [open, setOpen] = useState({ eyes: true, closed: true });
  const onReopen = useStableCallback(async (task: TaskBoardTask) => {
    if (!environmentId) return;
    setReopening((current) => new Set([...current, task.id]));
    const result = await reopen({
      environmentId,
      input: {
        ...(workspaceId ? { workspaceId } : {}),
        taskId: task.id,
        actor: props.member,
      },
    });
    setReopening((current) => new Set([...current].filter((id) => id !== task.id)));
    if (result._tag !== "Success") {
      toastManager.add({
        type: "error",
        title: "Could not reopen the task",
        description: task.title,
      });
    }
    refresh();
    props.onChanged();
  });

  if (review === null) {
    if (error === null) return <TaskSkeleton />;
    return (
      <Empty className="my-auto">
        <EmptyHeader>
          <EmptyTitle>The review could not be loaded</EmptyTitle>
          <EmptyDescription>{error}</EmptyDescription>
        </EmptyHeader>
        <Button variant="outline" onClick={refresh}>
          Try again
        </Button>
      </Empty>
    );
  }

  const { needsEyes, closedByProof } = review;
  if (needsEyes.length === 0 && closedByProof.length === 0) {
    return (
      <Empty className="my-auto">
        <EmptyHeader>
          <EmptyTitle>Nothing needs your eyes</EmptyTitle>
          <EmptyDescription>
            Once a day this shows the tasks waiting for your approval, and what agents finished and
            closed on their own.
          </EmptyDescription>
        </EmptyHeader>
        <Button size="sm" variant="outline" onClick={props.onShowAll}>
          Show all open tasks
        </Button>
      </Empty>
    );
  }

  return (
    // The bottom space lets the last row scroll clear of the floating help button.
    <div className="min-h-0 flex-1 overflow-y-auto pb-20">
      <Section
        title="Needs your eyes"
        count={needsEyes.length}
        note="Longest waiting first"
        open={open.eyes}
        onToggle={() => setOpen((current) => ({ ...current, eyes: !current.eyes }))}
      >
        {needsEyes.length === 0 ? (
          <p className="border-b border-border px-4 py-3 text-sm text-muted-foreground">
            Nothing needs your eyes.
          </p>
        ) : (
          <ul aria-label="Tasks that need your eyes">
            {needsEyes.map((task) => (
              <NeedsEyesRow
                key={task.id}
                task={task}
                meta={meta(task)}
                selected={selectedId === task.id}
                disabled={!props.canEdit || props.isBusy(task.id)}
                onOpen={props.onOpen}
                onApprove={onApprove}
                onSendBack={onSendBack}
              />
            ))}
          </ul>
        )}
      </Section>
      <Section
        title="Closed by proof"
        count={closedByProof.length}
        note={`Since ${day.since ? shortDay(day.since) : "yesterday"}`}
        open={open.closed}
        onToggle={() => setOpen((current) => ({ ...current, closed: !current.closed }))}
      >
        <p className="max-w-prose px-4 py-3 text-sm text-muted-foreground">
          {dailyReviewDigest(review)}
        </p>
        <ul aria-label="Tasks closed by proof" className="border-t border-border">
          {closedByProof.map((task) => (
            <ClosedRow
              key={task.id}
              task={task}
              meta={meta(task)}
              selected={selectedId === task.id}
              disabled={!props.canEdit || reopening.has(task.id)}
              onOpen={props.onOpen}
              onReopen={onReopen}
            />
          ))}
        </ul>
      </Section>
    </div>
  );
});

function Section(props: {
  readonly title: string;
  readonly count: number;
  readonly note: string;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={props.title}>
      <h2 className="sticky top-0 z-10 border-b border-border bg-background">
        <button
          type="button"
          aria-expanded={props.open}
          onClick={props.onToggle}
          className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @xl/tasks:min-h-9"
        >
          <ChevronRightIcon
            aria-hidden
            className={cn("size-3.5 text-muted-foreground", props.open && "rotate-90")}
          />
          <span className="font-semibold">{props.title}</span>
          <span className="text-xs text-muted-foreground tabular-nums">{props.count}</span>
          <span className="ml-auto text-xs text-muted-foreground">{props.note}</span>
        </button>
      </h2>
      {props.open ? props.children : null}
    </section>
  );
}

// Off-screen rows skip layout and paint, so a few hundred cards in review stay smooth.
const ROW_CLASS =
  "flex flex-col gap-2 border-b border-border px-4 py-2.5 [contain-intrinsic-size:auto_60px] [content-visibility:auto] @xl/tasks:flex-row @xl/tasks:items-center @xl/tasks:gap-3";
const BUTTON_CLASS = "h-11 flex-1 @xl/tasks:h-7 @xl/tasks:flex-none";

function RowTitle(props: {
  readonly task: TaskBoardTask;
  readonly meta: string;
  readonly onOpen: (taskId: string) => void;
}) {
  const { task } = props;
  return (
    <button
      type="button"
      onClick={() => props.onOpen(task.id)}
      className="min-h-11 min-w-0 flex-1 cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @xl/tasks:min-h-0"
    >
      <span className="line-clamp-2 text-sm font-medium">{task.title}</span>
      <span className="block truncate text-xs text-muted-foreground">{props.meta}</span>
    </button>
  );
}

const NeedsEyesRow = memo(function NeedsEyesRow(props: {
  readonly task: TaskBoardTask;
  readonly meta: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onOpen: (taskId: string) => void;
  readonly onApprove: (task: TaskBoardTask) => void;
  readonly onSendBack: (task: TaskBoardTask) => void;
}) {
  const { task, disabled } = props;
  return (
    <li className={cn(ROW_CLASS, props.selected && "bg-muted/50")}>
      <RowTitle task={task} meta={props.meta} onOpen={props.onOpen} />
      <div className="flex shrink-0 gap-2">
        <Button
          size="sm"
          variant="outline"
          className={BUTTON_CLASS}
          aria-label={`Send back: ${task.title}`}
          disabled={disabled}
          onClick={() => props.onSendBack(task)}
        >
          <Undo2Icon aria-hidden />
          Send back
        </Button>
        <Button
          size="sm"
          variant="outline"
          className={BUTTON_CLASS}
          aria-label={`Approve: ${task.title}`}
          disabled={disabled}
          onClick={() => props.onApprove(task)}
        >
          <CheckIcon aria-hidden />
          Approve
        </Button>
      </div>
    </li>
  );
});

const ClosedRow = memo(function ClosedRow(props: {
  readonly task: TaskBoardTask;
  readonly meta: string;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly onOpen: (taskId: string) => void;
  readonly onReopen: (task: TaskBoardTask) => void;
}) {
  const { task } = props;
  return (
    <li className={cn(ROW_CLASS, props.selected && "bg-muted/50")}>
      <RowTitle task={task} meta={props.meta} onOpen={props.onOpen} />
      <div className="flex shrink-0 gap-2">
        <Button
          size="sm"
          variant="outline"
          className={BUTTON_CLASS}
          aria-label={`Reopen: ${task.title}`}
          disabled={props.disabled}
          onClick={() => props.onReopen(task)}
        >
          <RotateCcwIcon aria-hidden />
          Reopen
        </Button>
      </div>
    </li>
  );
});
