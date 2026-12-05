/** Time for today's mail, short weekday inside a week, date after that. Uses the browser zone. */
export function formatMailWhen(iso: string, nowMs: number): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const now = new Date(nowMs);
  const sameDay = at.toDateString() === now.toDateString();
  if (sameDay) return at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const days = (nowMs - at.getTime()) / 86_400_000;
  if (days < 6) return at.toLocaleDateString([], { weekday: "short" });
  return at.toLocaleDateString([], { month: "short", day: "numeric" });
}

/** The name when the mail has one, otherwise the address. */
export function senderLabel(fromName: string, fromAddress: string): string {
  return fromName.trim() === "" ? fromAddress : fromName;
}
