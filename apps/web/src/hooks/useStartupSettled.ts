import { useAtomValue } from "@effect/atom-react";
import { useEffect, useState } from "react";

import { allReachableShellsLiveAtom } from "../state/shell";

const POST_PAINT_DEFER_MS = 150;

/**
 * Becomes true once reachable environment shells have received their live snapshot
 * and the chat screen has painted. Non-critical startup queries (benchmarks,
 * historical event feeds, workspace home reads) wait for this signal so they do not
 * contend with the shell snapshot or first paint.
 */
export function useStartupSettled(enabled = true): boolean {
  const shellsLive = useAtomValue(allReachableShellsLiveAtom);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (!enabled || !shellsLive || settled) return;
    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    rafId = window.requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        setSettled(true);
      }, POST_PAINT_DEFER_MS);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [shellsLive, enabled, settled]);

  return enabled && shellsLive && settled;
}
