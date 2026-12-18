import type { DutyRun } from "@t3tools/contracts";

import { cn } from "~/lib/utils";

/** The live strip on a running card: who runs it and the step it is on. */
export function LiveRunStrip({ run }: { readonly run: DutyRun }) {
  const step = run.steps.at(-1);
  return (
    <div
      aria-live="polite"
      className="flex min-w-0 items-center gap-1.5 rounded-md bg-state/15 px-2 py-1 text-xs"
      data-live-run={run.taskId}
    >
      <span
        aria-hidden
        className="size-1.5 shrink-0 rounded-full bg-state motion-safe:animate-pulse"
      />
      <span className="shrink-0 font-medium text-state-text">{run.agentId}</span>
      <span className="min-w-0 truncate text-muted-foreground">{step ?? "Starting"}</span>
    </div>
  );
}

/** The steps of a running card in the card detail, newest last. */
export function LiveRunSteps({
  run,
  className,
}: {
  readonly run: DutyRun;
  readonly className?: string;
}) {
  return (
    <ol aria-live="polite" className={cn("flex flex-col gap-1 text-xs", className)}>
      {run.steps.length === 0 ? <li className="text-muted-foreground">Starting</li> : null}
      {run.steps.map((step, index) => (
        // The list only grows at the end, so the index is a stable key.
        // oxlint-disable-next-line react/no-array-index-key
        <li key={`${index}:${step}`} className="text-muted-foreground wrap-anywhere">
          {step}
        </li>
      ))}
    </ol>
  );
}
