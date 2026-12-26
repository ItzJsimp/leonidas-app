import type { TaskBoardTask } from "@t3tools/contracts";
import { stepProgress } from "@t3tools/shared/livePlan";

import { useLiveSubSteps } from "./useLiveSubSteps";

/** "Step N of M" of the chat that works on the card now. Mount only for a row with an agent. */
export function LiveStepChip({
  task,
}: {
  readonly task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">;
}) {
  const progress = stepProgress(useLiveSubSteps(task));
  if (progress === null) return null;
  const { current, total } = progress;
  return (
    <span
      aria-label={`Agent on step ${current} of ${total}`}
      className="shrink-0 whitespace-nowrap text-2xs text-muted-foreground"
      role="img"
    >
      Step {current} of {total}
    </span>
  );
}
