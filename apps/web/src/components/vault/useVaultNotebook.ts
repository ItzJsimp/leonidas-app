import {
  type EnvironmentId,
  ProjectWriteFileError,
  type ProjectListVaultNotesResult,
} from "@t3tools/contracts";
import { runAtomCommand } from "@t3tools/client-runtime/state/runtime";
import * as Cause from "effect/Cause";
import * as Schema from "effect/Schema";
import { useEffect, useSyncExternalStore } from "react";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";

import { VaultNotebook } from "./vaultNotebook";

const LEGACY_NOTES_KEY = "leonidas-vault-notes";
const LEGACY_MOVED_KEY = "leonidas-vault-notes-moved";

const isWriteFileError = Schema.is(ProjectWriteFileError);
const quiet = { reportFailure: false } as const;
/** One per project, for as long as the app is open. */
const notebooks = new Map<string, VaultNotebook>();

function notebookFor(environmentId: EnvironmentId, cwd: string): VaultNotebook {
  const key = JSON.stringify([environmentId, cwd]);
  const open = notebooks.get(key);
  if (open) return open;
  const notebook = new VaultNotebook({
    list: async (): Promise<ProjectListVaultNotesResult | null> => {
      const result = await runAtomCommand(
        appAtomRegistry,
        projectEnvironment.listVaultNotes,
        { environmentId, input: { cwd } },
        quiet,
      );
      return result._tag === "Success" ? result.value : null;
    },
    write: async (relativePath, contents, expectedContents) => {
      const result = await runAtomCommand(
        appAtomRegistry,
        projectEnvironment.writeFile,
        {
          environmentId,
          input: {
            cwd,
            relativePath,
            contents,
            ...(expectedContents === undefined ? {} : { expectedContents }),
          },
        },
        quiet,
      );
      if (result._tag === "Success") return "saved";
      const error = Cause.squash(result.cause);
      return isWriteFileError(error) && error.failure === "file_changed" ? "changed" : "failed";
    },
    remove: async (name) => {
      const result = await runAtomCommand(
        appAtomRegistry,
        projectEnvironment.deleteVaultNote,
        { environmentId, input: { cwd, name } },
        quiet,
      );
      return result._tag === "Success";
    },
    readLegacy: () =>
      localStorage.getItem(LEGACY_MOVED_KEY) === null
        ? localStorage.getItem(LEGACY_NOTES_KEY)
        : null,
    // The old copy stays as a backup.
    markLegacyMoved: () => localStorage.setItem(LEGACY_MOVED_KEY, cwd),
  });
  notebooks.set(key, notebook);
  return notebook;
}

export function useVaultNotebook(environmentId: EnvironmentId, cwd: string) {
  const notebook = notebookFor(environmentId, cwd);
  const snapshot = useSyncExternalStore(notebook.subscribe, notebook.getSnapshot);
  // An agent can add notes between two visits.
  useEffect(() => {
    void notebook.load();
  }, [notebook]);
  return { notebook, ...snapshot };
}
