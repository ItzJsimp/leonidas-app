import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { FileTextIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { useThreadVisibleTurnItems } from "../../state/entities";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { threadMemoryFiles } from "./ThreadMemoryRow.logic";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "./threadDetailsPanelStyles";

/** Memory files this chat saved. Read-only: it reads the items already in client state. */
export function ThreadMemoryRow({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const threadRef = scopeThreadRef(environmentId, threadId);
  const items = useThreadVisibleTurnItems(threadRef);
  const files = threadMemoryFiles(items);

  if (files.length === 0) {
    return (
      <p className="px-2.5 py-1.5 text-sm text-muted-foreground">No memory saved in this chat</p>
    );
  }
  return (
    <>
      {files.map((file) => (
        <ThreadDetailsControl
          key={file.path}
          title={file.path}
          onClick={() => useRightPanelStore.getState().openFile(threadRef, file.path)}
        >
          <FileTextIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} />
          <span className={cn(THREAD_DETAILS_PANEL_LABEL_CLASS, "truncate")}>{file.name}</span>
        </ThreadDetailsControl>
      ))}
    </>
  );
}
