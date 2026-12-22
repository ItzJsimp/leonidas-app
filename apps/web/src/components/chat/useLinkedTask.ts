import type { EnvironmentId, TaskBoardCardUpdateInput } from "@t3tools/contracts";

import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { workspaceScopeInput } from "~/components/workspace/aiosWorkspace.logic";
import { activeWorkspaceId } from "~/components/workspace/aiosWorkspaceStore";
import { toastManager } from "~/components/ui/toast";
import { useVisibleInterval } from "~/hooks/useVisibleInterval";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardCardUpdate, taskBoardWorkspaceQuery } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";

import { chatCards, pickLinkedCard } from "./linkedTask.logic";

// The Tasks page polls every 5 s; a chat only needs its own card, so it polls at half that rate.
const LINKED_REFRESH_MS = 10_000;

type CardPatch = Pick<TaskBoardCardUpdateInput, "status" | "note">;

/**
 * The task card this chat works on, from the same cached board read the Tasks page uses.
 * `poll` is true for one caller per chat, so two parts of one screen never double the reads.
 * The read goes to the chat's own machine. Only this machine has a chosen workspace, so a chat
 * on another machine reads that machine's default board.
 */
export function useLinkedTask(environmentId: EnvironmentId, threadId: string, poll: boolean) {
  const isPrimary = usePrimaryEnvironmentId() === environmentId;
  const active = useActiveAiosWorkspace();
  const ready = !isPrimary || active.scopeReady;
  // threadId: the server sends only this chat's cards. The whole board was 6.7 MB on a large AIOS,
  // decoded on the main thread every poll.
  const workspace = useEnvironmentQuery(
    ready
      ? taskBoardWorkspaceQuery({
          environmentId,
          input: { ...(isPrimary ? active.scope : {}), threadId },
        })
      : null,
  );
  const { refresh } = workspace;
  useVisibleInterval(refresh, LINKED_REFRESH_MS, poll);
  const tasks = workspace.data?.tasks;
  const task = pickLinkedCard(tasks ?? [], threadId);
  const member = workspace.data?.member ?? null;

  const runCardUpdate = useAtomCommand(taskBoardCardUpdate, { reportFailure: false });
  const update = async (patch: CardPatch, failureTitle: string) => {
    if (!task || !member) return;
    const result = await runCardUpdate({
      environmentId,
      input: {
        ...workspaceScopeInput(activeWorkspaceId(environmentId)),
        taskId: task.id,
        actor: member,
        expectedUpdatedAt: task.updatedAt,
        ...patch,
      },
    });
    if (result._tag !== "Success") {
      toastManager.add({ type: "error", title: failureTitle, description: "Please try again." });
    }
    refresh();
  };

  return { task, member, cards: chatCards(tasks ?? [], threadId), update };
}
