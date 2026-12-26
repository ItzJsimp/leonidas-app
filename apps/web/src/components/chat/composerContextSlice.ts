import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";

import type { ContextWindowSnapshot } from "../../lib/contextWindow";
import type { VelocitySummary } from "./AgentVelocityMeter.logic";

/** Everything the composer needs to show context usage and offer compaction. */
export interface ComposerContextSlice {
  readonly contextWindow: ContextWindowSnapshot | null;
  readonly velocity: VelocitySummary | null | undefined;
  /** Compaction cannot run now. The composer layers its own gates on top. */
  readonly compactUnavailable: boolean;
  readonly compactDisabledReason: string | null;
  readonly onCompact: () => void;
  /** Fork the chat into a light copy. Unavailable until a reply has finished. */
  readonly lightCopyUnavailable: boolean;
  readonly onLightCopy: () => void;
  /** Hand the chat off to a new chat that starts from a handoff document. */
  readonly handoffUnavailable: boolean;
  readonly onHandoff: () => void;
  /** Start a fresh session from a short brief and stay in this chat. */
  readonly onHandoffInPlace: () => void;
}

export interface ComposerContextSliceInput {
  readonly contextWindow: ContextWindowSnapshot | null;
  readonly velocity: VelocitySummary | null | undefined;
  readonly compactUnavailable: boolean;
  readonly compactDisabledReason: string | null;
  readonly onCompact: () => void;
  readonly lightCopyUnavailable: boolean;
  readonly onLightCopy: () => void;
  /** Hand the chat off to a new chat that starts from a handoff document. */
  readonly handoffUnavailable: boolean;
  readonly onHandoff: () => void;
  /** Start a fresh session from a short brief and stay in this chat. */
  readonly onHandoffInPlace: () => void;
}

/**
 * Keeps the slice and `onCompact` referentially stable until a value changes, so a memoized
 * composer does not re-render because `ChatView` made a fresh callback.
 */
export function useComposerContextSlice(input: ComposerContextSliceInput): ComposerContextSlice {
  const onCompactRef = useRef(input.onCompact);
  useLayoutEffect(() => {
    onCompactRef.current = input.onCompact;
  });
  const onCompact = useCallback(() => onCompactRef.current(), []);
  const onLightCopy = useStableCallback(input.onLightCopy);
  const onHandoff = useStableCallback(input.onHandoff);
  const onHandoffInPlace = useStableCallback(input.onHandoffInPlace);
  const {
    contextWindow,
    velocity,
    compactUnavailable,
    compactDisabledReason,
    lightCopyUnavailable,
    handoffUnavailable,
  } = input;
  return useMemo(
    () => ({
      contextWindow,
      velocity,
      compactUnavailable,
      compactDisabledReason,
      onCompact,
      lightCopyUnavailable,
      onLightCopy,
      handoffUnavailable,
      onHandoff,
      onHandoffInPlace,
    }),
    [
      contextWindow,
      velocity,
      compactUnavailable,
      compactDisabledReason,
      onCompact,
      lightCopyUnavailable,
      onLightCopy,
      handoffUnavailable,
      onHandoff,
      onHandoffInPlace,
    ],
  );
}
