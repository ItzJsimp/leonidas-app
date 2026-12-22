import type { EnvironmentId } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";

import type { FileSaveCoordinator } from "./fileSaveCoordinator";
import {
  discardProjectFileDraft,
  keepProjectFileDraft,
  useProjectFileConflict,
} from "./projectFilesQueryState";

/** Asks which text to keep after an agent or another program changed a file with unsaved edits. */
export function FileConflictBar(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly relativePath: string;
  readonly saveCoordinator: Pick<FileSaveCoordinator, "change" | "discard">;
}) {
  const { environmentId, cwd, relativePath, saveCoordinator } = props;
  if (!useProjectFileConflict(environmentId, cwd, relativePath)) return null;
  return (
    <div
      role="alert"
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-warning/32 bg-warning-surface px-3 py-2 text-xs text-warning-foreground"
    >
      <p className="min-w-0 flex-1 basis-40">
        This file changed on disk. Your edits are not saved.
      </p>
      <Button
        size="xs"
        variant="outline"
        onClick={() => {
          saveCoordinator.discard();
          discardProjectFileDraft(environmentId, cwd, relativePath);
        }}
      >
        Discard my edits
      </Button>
      <Button
        size="xs"
        onClick={() => {
          const draft = keepProjectFileDraft(environmentId, cwd, relativePath);
          if (draft !== null) saveCoordinator.change(draft);
        }}
      >
        Replace with my version
      </Button>
    </div>
  );
}
