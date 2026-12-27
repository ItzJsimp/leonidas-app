import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  TaskBoardProperties,
  TaskBoardPropertySetInput,
} from "@t3tools/contracts";
import { useState } from "react";

import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardPropertiesQuery, taskBoardPropertySet } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";

import { failureText } from "./useTaskActions.logic";

const NONE: TaskBoardProperties = {};
const HIDDEN_KEY = "leonidas-tasks:hidden-properties:v1";

export type PropertyChange = Pick<TaskBoardPropertySetInput, "projectSlug" | "key" | "property">;

function readHidden(): ReadonlyArray<string> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(HIDDEN_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The custom properties of every project, with one save for add, change and delete. The hidden
 * columns stay on this computer, like the built-in columns.
 */
export function useTaskProperties(environmentId: EnvironmentId | null, member: string) {
  const { scope, scopeReady } = useActiveAiosWorkspace();
  const query = useEnvironmentQuery(
    environmentId && scopeReady ? taskBoardPropertiesQuery({ environmentId, input: scope }) : null,
  );
  const run = useAtomCommand(taskBoardPropertySet, { reportFailure: false });
  const allowed = useAtomValue(taskBoardPropertySet.permissionAtom(environmentId));
  const [hidden, setHiddenState] = useState(readHidden);
  const { refresh } = query;

  /** Resolves null when saved, else the text to show in the form. */
  const save = async (change: PropertyChange): Promise<string | null> => {
    if (!environmentId) return "The task server is not connected.";
    const result = await run({ environmentId, input: { ...scope, actor: member, ...change } });
    if (result._tag === "Success") {
      refresh();
      return null;
    }
    return isAtomCommandInterrupted(result)
      ? "The save stopped. Try again."
      : failureText(squashAtomCommandFailure(result), "Please try again.");
  };

  const setHidden = (key: string, hide: boolean) => {
    const next = hide ? [...new Set([...hidden, key])] : hidden.filter((item) => item !== key);
    setHiddenState(next);
    try {
      window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
    } catch {
      // A blocked store keeps the choice for this visit only.
    }
  };

  return {
    byProject: query.data ?? NONE,
    canEdit: Boolean(environmentId && scopeReady && member && allowed),
    save,
    hidden,
    setHidden,
  };
}
