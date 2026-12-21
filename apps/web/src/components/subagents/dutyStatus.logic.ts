import type { DutiesStatusResult } from "@t3tools/contracts";

/** The one line for each reason a Duty starts nothing. The server sends the reason code. */
const IDLE_TEXT: Readonly<Record<string, string>> = {
  paused: "Paused: all agents are paused.",
  "quota-reserve": "Waiting: quota reserve reached, keeping quota for you.",
  "dollar-cap": "Waiting: daily dollar cap reached.",
  "away-hours": "Waiting: outside its run hours.",
  "no-cards": "Idle: no cards waiting in its Stage.",
};

/** One line on what an on-duty agent is doing now, or null when it is off duty. */
export function dutyStatusLine(status: DutiesStatusResult, agentId: string): string | null {
  const duty = status.duties.find((item) => item.agentId === agentId);
  if (duty === undefined || !duty.onDuty) return null;
  const runs = status.runs.filter((run) => run.agentId === agentId);
  if (runs.length > 0) {
    return runs.length === 1 ? `Running ${runs[0]!.taskId}` : `Running ${runs.length} cards`;
  }
  if (status.paused) return IDLE_TEXT["paused"]!;
  const reason = status.idle.find((item) => item.agentId === agentId)?.reason;
  // No reason yet means the runner has not woken since the Duty was saved.
  return reason === undefined
    ? "Starting: waiting for the next check."
    : (IDLE_TEXT[reason] ?? reason);
}
