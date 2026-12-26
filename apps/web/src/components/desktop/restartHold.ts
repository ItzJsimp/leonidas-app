import type { ServerRestartPauseStatus } from "@t3tools/contracts";
import { create } from "zustand";

/** Commands that never end must not keep an update out for good (decision 0103). */
const HOLD_LIMIT_MS = 4 * 60 * 60 * 1_000;
/** How long an approved change waits for a moment with no command before agents must pause. */
const GAP_WAIT_MS = 15 * 60 * 1_000;
/** The server reads every chat for this answer, so ask seldom. */
export const HOLD_CHECK_MS = 15_000;

export type RestartCommand = NonNullable<ServerRestartPauseStatus["commands"]>[number];

/** The commands an automatic restart waits for. The update button shows them. */
export const useRestartHoldStore = create<{
  readonly commands: ReadonlyArray<RestartCommand>;
  /** When the wait began. A newer build keeps it, so many builds cannot add up to an endless wait. */
  readonly sinceMs: number | null;
}>()(() => ({ commands: [], sinceMs: null }));

/** Stores what the server reports, and returns how long commands have held the restart. */
export function noteRestartCommands(
  commands: ReadonlyArray<RestartCommand>,
  nowMs: number,
): { readonly commandCount: number; readonly waitedMs: number } {
  const sinceMs = useRestartHoldStore.getState().sinceMs ?? (commands.length > 0 ? nowMs : null);
  useRestartHoldStore.setState({ commands, sinceMs });
  return { commandCount: commands.length, waitedMs: sinceMs === null ? 0 : nowMs - sinceMs };
}

/**
 * What live commands mean for an automatic restart. "wait" lets agents work on and looks for a gap.
 * "pause" stops new commands, so the last one ends. Only a change the owner approved may pause.
 */
export function restartHoldStep(input: {
  readonly commandCount: number;
  readonly waitedMs: number;
  readonly approved: boolean;
}): "go" | "wait" | "pause" {
  if (input.commandCount === 0 || input.waitedMs >= HOLD_LIMIT_MS) return "go";
  return input.approved && input.waitedMs >= GAP_WAIT_MS ? "pause" : "wait";
}
