import type { TaskBoardTask } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { taskChats } from "@t3tools/shared/taskPresence";

import { deriveActivePlanState } from "~/session-logic";
import { useThreadProjection, useThreadShells } from "~/state/entities";

export interface LiveSubStep {
  readonly text: string;
  readonly status: "pending" | "inProgress" | "completed";
}

const NONE: ReadonlyArray<LiveSubStep> = [];

/**
 * The to-do steps of the chat that works on this card now, read from the thread state the chat
 * already holds, so there is no extra server read. No running chat means no steps.
 */
export function useLiveSubSteps(
  task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">,
): ReadonlyArray<LiveSubStep> {
  const shells = useThreadShells();
  const working = taskChats(task, new Map(shells.map((shell) => [shell.id as string, shell]))).find(
    (chat) => chat.status !== "idle",
  );
  const shell = working ? shells.find((item) => item.id === working.threadId) : undefined;
  const ref = shell ? scopeThreadRef(shell.environmentId, shell.id) : null;
  const plan = deriveActivePlanState(useThreadProjection(ref)?.projection ?? null, undefined);
  return plan === null ? NONE : plan.steps.map(({ step, status }) => ({ text: step, status }));
}
