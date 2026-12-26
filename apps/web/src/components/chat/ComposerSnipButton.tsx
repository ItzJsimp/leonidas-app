import type { DesktopRecentSnip } from "@t3tools/contracts";
import { ScissorsIcon } from "lucide-react";
import { memo, useCallback, useMemo, useState } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { getDesktopSnipBridge, snipResultToFile } from "~/lib/desktopSnip";
import { toastManager } from "../ui/toast";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Two frames let the pressed button and its tooltip leave the screen before the capture. */
async function afterTwoFrames(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/** Taking a snip and listing the recent ones. Shared by the snip button and the plus menu. */
export function useDesktopSnips(
  /** Receives the snip as an image file for the current draft. */
  onSnip: (file: File) => void,
) {
  const [busy, setBusy] = useState(false);
  const [recent, setRecent] = useState<ReadonlyArray<DesktopRecentSnip> | null>(null);
  const bridge = getDesktopSnipBridge();

  const reportError = useCallback((title: string, error: unknown) => {
    toastManager.add({
      type: "error",
      title,
      description: error instanceof Error ? error.message : "Try again.",
    });
  }, []);

  const loadRecent = useCallback(
    (open: boolean) => {
      const current = getDesktopSnipBridge();
      if (!open || !current) return;
      current
        .listRecentSnips()
        .then(setRecent)
        .catch((error: unknown) => reportError("Could not list your recent snips", error));
    },
    [reportError],
  );

  const attachRecent = useCallback(
    async (path: string) => {
      try {
        const file = snipResultToFile(await getDesktopSnipBridge()!.readSnip(path));
        if (file) onSnip(file);
      } catch (error) {
        reportError("Could not open that snip", error);
      }
    },
    [onSnip, reportError],
  );

  const openFolder = useCallback(() => {
    getDesktopSnipBridge()
      ?.openSnipsFolder()
      .catch((error: unknown) => reportError("Could not open the snips folder", error));
  }, [reportError]);

  const snip = useCallback(async () => {
    const current = getDesktopSnipBridge();
    if (!current || busy) return;
    setBusy(true);
    try {
      await afterTwoFrames();
      const file = snipResultToFile(await current.startSnip());
      if (file) onSnip(file);
    } catch (error) {
      reportError("Could not take the snip", error);
    } finally {
      setBusy(false);
    }
  }, [busy, onSnip, reportError]);

  const available = bridge !== undefined;
  return useMemo(
    () => ({ available, busy, recent, loadRecent, attachRecent, openFolder, snip }),
    [available, busy, recent, loadRecent, attachRecent, openFolder, snip],
  );
}

export const ComposerSnipButton = memo(function ComposerSnipButton({
  onSnip,
}: {
  readonly onSnip: (file: File) => void;
}) {
  const { available, busy, snip } = useDesktopSnips(onSnip);
  const hotkey = useClientSettings((settings) => settings.snipShortcutEnabled);
  if (!available) return null;

  const keys = /mac/i.test(navigator.platform) ? "Cmd+Shift+X" : "Ctrl+Shift+X";
  const label = hotkey ? `Snip the screen (${keys})` : "Snip the screen";
  return (
    <Tooltip open={busy ? false : undefined}>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={busy}
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => void snip()}
            aria-label="Snip the screen"
          />
        }
      >
        <ScissorsIcon />
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
});
