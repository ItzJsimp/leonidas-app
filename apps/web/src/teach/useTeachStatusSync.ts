import { Schema } from "effect";
import { useEffect } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { AIOS_FOLDER_STORAGE_KEY, DEFAULT_AIOS_FOLDER } from "~/onboarding/leonidasSetup.logic";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { teachStatusSync } from "~/state/teachStatus";
import { useAtomCommand } from "~/state/use-atom-command";

import { startTeachStatusSync } from "./teachStatus";

/** Loads and saves the teaching record through the server. Mount it once. */
export function useTeachStatusSync(): void {
  const environmentId = usePrimaryEnvironmentId();
  const [aiosFolder] = useLocalStorage(AIOS_FOLDER_STORAGE_KEY, DEFAULT_AIOS_FOLDER, Schema.String);
  const run = useAtomCommand(teachStatusSync, { reportFailure: false });
  useEffect(() => {
    if (!environmentId) return;
    return startTeachStatusSync(async (record) => {
      const result = await run({
        environmentId,
        input: { record, aiosFolder: aiosFolder.trim() === "" ? null : aiosFolder },
      });
      return result._tag === "Success" ? result.value : null;
    });
    // `run` is a stable callback; the sync restarts only when the server or the folder changes.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [environmentId, aiosFolder]);
}
