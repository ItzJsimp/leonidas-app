import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useAiosProjectRoot } from "~/components/workspace/useAiosProjectRoot";
import { projectEnvironment } from "~/state/projects";
import { useEnvironmentQuery } from "~/state/query";

import { parseAiName } from "./guides";

/**
 * The AI's name, from the identity file in the AIOS folder. It is null while the file loads and when
 * no AIOS is open or no name is saved. The query is shared, so the file is read once per session.
 */
export function useAiName(): string | null {
  const { environmentId } = useActiveAiosWorkspace();
  const { root } = useAiosProjectRoot();
  const file = useEnvironmentQuery(
    environmentId && root
      ? projectEnvironment.readFile({
          environmentId,
          input: { cwd: root, relativePath: "CLAUDE.md" },
        })
      : null,
  );
  return file.data ? parseAiName(file.data.contents) : null;
}
