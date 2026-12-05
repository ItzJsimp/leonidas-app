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

const MAX_SUBJECT = 200;

/** One line, with a single `Re:` in front. The subject comes from the sender and becomes a header. */
export function replySubject(subject: string): string {
  const line = subject
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim()
    .slice(0, MAX_SUBJECT);
  if (line === "") return "Re: (no subject)";
  return /^re:/i.test(line) ? line : `Re: ${line}`;
}

/** Who to answer and under what subject: the last message not from this mailbox, or the first. */
export function replyDraftFor(
  mailbox: string,
  subject: string,
  messages: ReadonlyArray<{ readonly fromAddress: string; readonly subject: string }>,
): { readonly to: string; readonly subject: string } {
  const own = mailbox.trim().toLowerCase();
  const target =
    messages.toReversed().find((m) => m.fromAddress.trim().toLowerCase() !== own) ?? messages[0];
  return { to: target?.fromAddress ?? "", subject: replySubject(subject) };
}

/** The name when the mail has one, otherwise the address. */
export function senderLabel(fromName: string, fromAddress: string): string {
  return fromName.trim() === "" ? fromAddress : fromName;
}
