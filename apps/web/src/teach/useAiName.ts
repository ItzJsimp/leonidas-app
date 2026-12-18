import { useLocation } from "@tanstack/react-router";
import * as Schema from "effect/Schema";

import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useAiosProjectRoot } from "~/components/workspace/useAiosProjectRoot";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { AIOS_FOLDER_STORAGE_KEY } from "~/onboarding/leonidasSetup.logic";
import { folderInspectionRequest } from "~/onboarding/folderInspection.logic";
import { filesystemEnvironment } from "~/state/filesystem";
import { projectEnvironment } from "~/state/projects";
import { useEnvironmentQuery } from "~/state/query";

import { resolveAiName } from "./guides";

/**
 * The AI's name. Setup writes it in the identity file of the AIOS folder. An older AIOS has no such
 * line, so the name in its workspace.json stands in. It is null while the file loads and when no
 * AIOS is open. The query is shared, so the file is read once per session.
 */
export function useAiName(): string | null {
  const { environmentId, active } = useActiveAiosWorkspace();
  const { root } = useAiosProjectRoot();
  // The server lists an AIOS only after it has a workspace.json or a project. Right after setup it
  // has neither, so use the folder that setup saved.
  const [setupFolder] = useLocalStorage(AIOS_FOLDER_STORAGE_KEY, "", Schema.String);
  // Only the server can turn a saved "~/..." into a real path.
  const request =
    root === null && setupFolder
      ? folderInspectionRequest(environmentId ?? undefined, setupFolder, [])
      : null;
  const inspected = useEnvironmentQuery(
    request ? filesystemEnvironment.inspectFolder(request) : null,
  );
  // Setup writes the file in its last step. A read before that would keep an empty result.
  const inSetup = useLocation({ select: (location) => location.pathname === "/welcome" });
  const cwd = inSetup ? undefined : (root ?? inspected.data?.resolvedPath);
  const file = useEnvironmentQuery(
    environmentId && cwd
      ? projectEnvironment.readFile({
          environmentId,
          input: { cwd, relativePath: "CLAUDE.md" },
        })
      : null,
  );
  // Wait for the file, so the heading does not change from the workspace name to the AI's name.
  if (file.data === null && file.error === null) return null;
  return resolveAiName(file.data?.contents ?? "", active?.name);
}
