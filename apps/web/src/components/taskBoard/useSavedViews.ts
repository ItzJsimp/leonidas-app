import type { EnvironmentId, TaskBoardSavedView } from "@t3tools/contracts";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { toastManager } from "~/components/ui/toast";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardViewsQuery, taskBoardViewsSet } from "~/state/taskBoard";
import { randomUUID } from "~/lib/utils";
import { useAtomCommand } from "~/state/use-atom-command";

import { addSavedView, makeSavedView, removeSavedView } from "./savedViews.logic";
import type { TasksPrefs } from "./tasksPage.logic";

const NONE: ReadonlyArray<TaskBoardSavedView> = [];

/** The member's saved views from the server, with save and delete. Both write the whole list. */
export function useSavedViews(environmentId: EnvironmentId | null, member: string) {
  const { scope, scopeReady } = useActiveAiosWorkspace();
  const ready = Boolean(environmentId && scopeReady && member);
  const input = { ...scope, member };
  const query = useEnvironmentQuery(
    ready && environmentId ? taskBoardViewsQuery({ environmentId, input }) : null,
  );
  const run = useAtomCommand(taskBoardViewsSet, { reportFailure: false });
  const views = query.data ?? NONE;
  const { refresh } = query;

  const write = async (next: ReadonlyArray<TaskBoardSavedView>) => {
    if (!environmentId) return;
    const result = await run({ environmentId, input: { ...input, views: next } });
    if (result._tag !== "Success") {
      toastManager.add({ type: "error", title: "Could not save your views" });
    }
    refresh();
  };

  return {
    enabled: ready,
    views,
    save: (name: string, prefs: TasksPrefs) => {
      const view = makeSavedView(name, prefs, randomUUID());
      if (view) void write(addSavedView(views, view));
    },
    remove: (id: string) => void write(removeSavedView(views, id)),
  };
}
