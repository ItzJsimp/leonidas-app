import type {
  EnvironmentId,
  OrchestrationV2PendingBackgroundTask,
  ThreadId,
} from "@t3tools/contracts";
import { backgroundCommandText } from "@t3tools/shared/describeCommand";
import { TASK_COMMAND_HOLD_ENABLED } from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import { DateTime } from "effect";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { cn } from "~/lib/utils";
import { useDesktopUpdateState, useUpdatePreferencesStore } from "../../state/desktopUpdate";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { AgentElapsed, formatCompactElapsedSeconds } from "./AgentElapsed";
import { commandProgress, type CommandProgress } from "./commandProgress";
import { MessageCopyButton } from "./MessageCopyButton";

// Same default as the server limit (BackgroundCommandLimit.ts). An extension is not sent yet.
const DEFAULT_LIMIT_MS = 30 * 60_000;
const OPEN_READ_MS = 2_000;
const CLOSED_READ_MS = 5_000;
/** Output that stands still this long is worth a word: the command may be stuck. */
const QUIET_MS = 3 * 60_000;

interface CommandOutput {
  /** null until the first read ends. */
  readonly text: string | null;
  readonly progress: CommandProgress | null;
  readonly changedAt: number;
  readonly readAt: number;
}

const NO_OUTPUT: CommandOutput = { text: null, progress: null, changedAt: 0, readAt: 0 };

/** The bar never moves back while the command counts to the same total. */
function nextProgress(
  before: CommandProgress | null,
  after: CommandProgress | null,
): CommandProgress | null {
  if (after === null) return before;
  return before?.total === after.total && before.done > after.done ? before : after;
}

/** The last lines a command wrote. Reads often while they show, seldom while they do not. */
function useCommandOutput(input: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly taskId: string;
  readonly open: boolean;
}): CommandOutput {
  const { environmentId, threadId, taskId, open } = input;
  const [output, setOutput] = useState(NO_OUTPUT);
  const read = useAtomCommand(orchestrationEnvironment.readBackgroundCommandOutput, {
    reportFailure: false,
  });
  useEffect(() => {
    let live = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      const result = await read({ environmentId, input: { threadId, taskId } });
      if (!live) return;
      const readAt = Date.now();
      if (result._tag === "Failure") {
        // This provider shares no output, or the command just ended. Opening the row tries again.
        clearInterval(timer);
        setOutput((before) => ({ ...before, text: before.text ?? "" }));
        return;
      }
      const { text } = result.value;
      setOutput((before) => ({
        text,
        progress: nextProgress(before.progress, commandProgress(text)),
        changedAt: before.text === text ? before.changedAt : readAt,
        readAt,
      }));
    };
    const timer = setInterval(() => void load(), open ? OPEN_READ_MS : CLOSED_READ_MS);
    void load();
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [open, read, environmentId, threadId, taskId]);
  return output;
}

type CommandTask = Extract<OrchestrationV2PendingBackgroundTask, { kind: "command" }>;

export function commandTasks(
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
): ReadonlyArray<CommandTask> {
  return tasks.filter((task): task is CommandTask => task.kind === "command");
}

/** Task commands that delay an automatic install; 0 when nothing is held back. */
export function updateWaitCount(input: {
  readonly updateDownloaded: boolean;
  readonly autoInstall: boolean;
  readonly tasks: ReadonlyArray<CommandTask>;
  readonly holdEnabled?: boolean;
}): number {
  if (!input.updateDownloaded || !input.autoInstall) return 0;
  if (!(input.holdEnabled ?? TASK_COMMAND_HOLD_ENABLED)) return 0;
  return input.tasks.filter((task) => task.service !== true).length;
}

/** What a reader needs to know at a glance: how far it is, or that it went quiet. */
export function commandStatusText(input: {
  readonly service: boolean;
  readonly progress: CommandProgress | null;
  readonly quietMs: number;
}): string | null {
  if (input.service) return "Stays on until you stop it";
  if (input.quietMs >= QUIET_MS) {
    return `No new output for ${formatCompactElapsedSeconds(input.quietMs / 1000)}`;
  }
  if (input.progress === null) return null;
  const { done, total } = input.progress;
  return total === 100 ? `${done}%` : `${done.toLocaleString()} of ${total.toLocaleString()}`;
}

function BackgroundCommandRow(props: {
  readonly task: CommandTask;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const { task, environmentId, threadId } = props;
  const [open, setOpen] = useState(false);
  const [stopping, setStopping] = useState(false);
  const detailsId = useId();
  const stopCommand = useAtomCommand(orchestrationEnvironment.stopBackgroundCommand);
  const output = useCommandOutput({ environmentId, threadId, taskId: task.taskId, open });
  const { label, command } = backgroundCommandText(task);
  const service = task.service === true;
  const startedAt = task.startedAt === undefined ? null : DateTime.formatIso(task.startedAt);
  const status = commandStatusText({
    service,
    progress: output.progress,
    quietMs: output.text ? output.readAt - output.changedAt : 0,
  });
  const stop = async () => {
    setStopping(true);
    const result = await stopCommand({ environmentId, input: { threadId, taskId: task.taskId } });
    setStopping(false);
    if (result._tag === "Failure") {
      toastManager.add({ type: "error", title: "Could not stop the command. Try again." });
    }
  };
  return (
    <li className="@container min-w-0 py-0.5">
      <div className="flex min-w-0 items-center gap-1">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-expanded={open}
                aria-controls={open ? detailsId : undefined}
                onClick={() => setOpen((value) => !value)}
                className="flex min-h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1 text-start transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring max-sm:min-h-11"
              />
            }
          >
            <ChevronDownIcon
              aria-hidden
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform duration-150",
                !open && "-rotate-90",
              )}
            />
            <span className="flex min-w-0 flex-1 flex-col @min-[440px]:flex-row @min-[440px]:items-center @min-[440px]:gap-3">
              <span className={cn("min-w-0 text-xs text-foreground", !open && "truncate")}>
                {label}
              </span>
              <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tabular-nums @min-[440px]:ms-auto">
                {status === null ? null : <span>{status}</span>}
                {status !== null && startedAt !== null ? <span aria-hidden>·</span> : null}
                {startedAt === null ? null : (
                  <AgentElapsed agent={{ status: "running", startedAt, completedAt: null }} />
                )}
              </span>
            </span>
          </TooltipTrigger>
          {command === null || open ? null : (
            <TooltipPopup side="top" variant="code">
              {command}
            </TooltipPopup>
          )}
        </Tooltip>
        <Button
          size="xs"
          variant="ghost-muted"
          className="max-sm:min-h-11"
          aria-label={`Stop: ${label}`}
          disabled={stopping}
          onClick={() => void stop()}
        >
          {stopping ? "Stopping..." : "Stop"}
        </Button>
      </div>
      {output.progress === null || service ? null : (
        <div
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={output.progress.total}
          aria-valuenow={output.progress.done}
          className="mx-1 mb-1 h-1 overflow-hidden rounded-full bg-input"
        >
          <div
            className="h-full origin-left rounded-full bg-state transition-transform duration-240"
            style={{ transform: `scaleX(${output.progress.done / output.progress.total})` }}
          />
        </div>
      )}
      {open ? (
        <div id={detailsId} className="flex min-w-0 flex-col gap-1.5 px-1 pt-0.5 pb-1.5">
          {command === null ? null : (
            <CodeBlock
              title="Command"
              action={
                <MessageCopyButton
                  text={command}
                  label="Copy command"
                  size="icon-xs"
                  variant="ghost"
                />
              }
            >
              {command}
            </CodeBlock>
          )}
          <CodeBlock title="Latest output">
            {output.text === null ? "Loading..." : output.text.trim() || "No output yet."}
          </CodeBlock>
          {service || startedAt === null ? null : (
            <p className="text-xs text-muted-foreground">
              Time limit: {formatCompactElapsedSeconds((task.timeoutMs ?? DEFAULT_LIMIT_MS) / 1000)}
            </p>
          )}
        </div>
      ) : null}
    </li>
  );
}

function CodeBlock(props: {
  readonly title: string;
  readonly action?: React.ReactNode;
  readonly children: string;
}) {
  return (
    <div className="min-w-0">
      <div className="flex min-h-6 items-center justify-between text-xs text-muted-foreground">
        {props.title}
        {props.action}
      </div>
      <pre className="max-h-40 overflow-auto rounded-sm bg-muted p-1.5 font-mono text-2xs whitespace-pre-wrap text-foreground select-text wrap-anywhere">
        {props.children}
      </pre>
    </div>
  );
}

/** Every live command in plain words. A row opens to the full command and its output. */
export function BackgroundCommandRows(props: {
  readonly tasks: ReadonlyArray<CommandTask>;
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const updateState = useDesktopUpdateState();
  const holding = updateWaitCount({
    updateDownloaded:
      updateState?.status === "downloaded" || updateState?.localUpdateSha !== undefined,
    autoInstall: useUpdatePreferencesStore((store) => store.autoUpdateWhenSafe),
    tasks: props.tasks,
  });
  return (
    <>
      {holding > 0 ? (
        <span className="mt-1 inline-flex rounded-sm bg-warning px-1.5 text-xs font-medium text-background">
          Update waits for {holding} {holding === 1 ? "task" : "tasks"}
        </span>
      ) : null}
      <ul className="m-0 flex max-h-[40dvh] list-none flex-col overflow-y-auto overscroll-contain p-0">
        {props.tasks.map((task) => (
          <BackgroundCommandRow
            key={task.taskId}
            task={task}
            environmentId={props.environmentId}
            threadId={props.threadId}
          />
        ))}
      </ul>
    </>
  );
}
