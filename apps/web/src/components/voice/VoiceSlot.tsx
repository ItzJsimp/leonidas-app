import { useCallback, useState } from "react";

/**
 * The composer swaps its button row as it collapses, expands or shows a question. The mic lives in
 * one host element that moves into the row on screen, so a live take survives every swap.
 */
export function useVoiceHost(): HTMLElement {
  const [host] = useState(() => {
    const element = document.createElement("div");
    element.className = "flex shrink-0 items-center";
    return element;
  });
  return host;
}

/** Marks where the mic shows. Render one slot in each layout of the composer. */
export function VoiceSlot({ host, className }: { host: HTMLElement; className?: string }) {
  const attach = useCallback(
    (slot: HTMLDivElement | null) => {
      if (slot) slot.append(host);
    },
    [host],
  );
  return <div ref={attach} data-voice-slot="" className={className} />;
}
