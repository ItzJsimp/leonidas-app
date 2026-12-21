import type { ScopedThreadRef } from "@t3tools/contracts";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ArchiveIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { setArchiveRetroPending, useArchiveRetroPending } from "~/lib/archiveRetroPending";
import { Button } from "../ui/button";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";

function SkipArchiveRetroButton({ threadRef }: { threadRef: ScopedThreadRef }) {
  const archive = useOrchestrationCommand(threadEnvironment.archive, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="xs"
      variant="ghost"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        // A second command makes the server stop the retro and apply the archive or settle at once.
        void archive({
          environmentId: threadRef.environmentId,
          input: { threadId: threadRef.threadId, retro: "skip" },
        }).finally(() => setBusy(false));
      }}
    >
      Skip
    </Button>
  );
}

/** Shown while an archive waits on its retro. The chat archives itself when the retro run ends. */
export function useArchiveRetroBanner(
  threadRef: ScopedThreadRef | null,
  isWorking: boolean,
): ComposerBannerStackItem | null {
  const key = threadRef ? scopedThreadKey(threadRef) : "";
  const pending = useArchiveRetroPending(key);
  const seenWorking = useRef(false);
  useEffect(() => {
    if (!pending) {
      seenWorking.current = false;
    } else if (isWorking) {
      seenWorking.current = true;
    } else if (seenWorking.current) {
      // The retro ended, so the server has archived the chat.
      setArchiveRetroPending(key, false);
    }
  }, [pending, isWorking, key]);
  if (!pending || !threadRef) return null;
  return {
    id: `archive-retro:${key}`,
    variant: "info",
    priority: "activity",
    icon: <ArchiveIcon />,
    title: "Running retro, then archiving",
    actions: <SkipArchiveRetroButton threadRef={threadRef} />,
  };
}
