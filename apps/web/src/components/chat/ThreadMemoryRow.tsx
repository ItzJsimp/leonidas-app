import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { FileTextIcon } from "lucide-react";
import { useMemo } from "react";

import { useRightPanelStore } from "../../rightPanelStore";
import { useThreadVisibleTurnItems } from "../../state/entities";
import { Button } from "../ui/button";
import { threadMemoryFiles } from "./ThreadMemoryRow.logic";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
  THREAD_DETAILS_PANEL_ROW_CLASS,
} from "./threadDetailsPanelStyles";

/** Memory files this chat saved. Read-only: it reads the items already in client state. */
export function ThreadMemoryRow({
  environmentId,
  threadId,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
}) {
  const threadRef = useMemo(
    () => scopeThreadRef(environmentId, threadId),
    [environmentId, threadId],
  );
  const items = useThreadVisibleTurnItems(threadRef);
  const files = useMemo(() => threadMemoryFiles(items), [items]);

  if (files.length === 0) {
    return (
      <p className="px-2.5 py-1.5 text-[13px] text-muted-foreground">
        No memory saved in this chat
      </p>
    );
  }
  return (
    <>
      {files.map((file) => (
        <Button
          key={file.path}
          variant="ghost"
          title={file.path}
          className={THREAD_DETAILS_PANEL_ROW_CLASS}
          onClick={() => useRightPanelStore.getState().openFile(threadRef, file.path)}
        >
          <FileTextIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} />
          <span className={`${THREAD_DETAILS_PANEL_LABEL_CLASS} truncate`}>{file.name}</span>
        </Button>
      ))}
    </>
  );
}
