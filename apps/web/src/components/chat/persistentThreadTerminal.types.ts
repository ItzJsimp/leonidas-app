import type { ThreadId } from "@t3tools/contracts";

export const SCRIPT_TERMINAL_COLS = 120;

export const SCRIPT_TERMINAL_ROWS = 30;

export interface TerminalLaunchContext {
  threadId: ThreadId;
  cwd: string;
  worktreePath: string | null;
}
