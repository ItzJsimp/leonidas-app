import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect } from "react";

import { pickLinkedCard } from "~/components/chat/linkedTask.logic";
import { isOpen } from "~/components/taskBoard/taskBoard.logic";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useVisibleInterval } from "~/hooks/useVisibleInterval";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardWorkspaceQuery } from "~/state/taskBoard";

import { setSidebarCards, type SidebarCard } from "./sidebarCards";

const REFRESH_MS = 30_000;
/** Rows past this wait for a scroll, so their card titles do too. */
const SIDEBAR_CARD_THREADS = 40;

/**
 * One board read for the whole sidebar. It sends the shown chats' ids, and the server returns only
 * the cards linked to them. It renders nothing and fills `useSidebarCards`. The rows never poll.
 * shortcut: only chats on this machine, and only the first rows; extend when remote chats need it.
 */
export function SidebarCardsSync(props: {
  readonly threads: ReadonlyArray<{ readonly id: string; readonly environmentId: EnvironmentId }>;
}) {
  const primary = usePrimaryEnvironmentId();
  const active = useActiveAiosWorkspace();
  const threadIds = props.threads
    .filter((thread) => thread.environmentId === primary)
    .slice(0, SIDEBAR_CARD_THREADS)
    .map((thread) => thread.id as string)
    .toSorted();
  // A string key, so the effect below runs when the ids change and not on every render.
  const key = threadIds.join(",");
  const workspace = useEnvironmentQuery(
    primary && active.scopeReady && threadIds.length > 0
      ? taskBoardWorkspaceQuery({
          environmentId: primary,
          input: { ...active.scope, threadIds },
        })
      : null,
  );
  useVisibleInterval(workspace.refresh, REFRESH_MS, true);
  const tasks = workspace.data?.tasks;
  useEffect(() => {
    if (!tasks) return;
    const next = new Map<string, SidebarCard>();
    for (const id of key === "" ? [] : key.split(",")) {
      const card = pickLinkedCard(tasks, id);
      if (card && isOpen(card)) next.set(id, { id: card.id, title: card.title });
    }
    setSidebarCards(next);
  }, [tasks, key]);
  return null;
}
