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

/** Splits text on web addresses. Long tracking addresses read as their site name. */
export function splitLinks(
  text: string,
): ReadonlyArray<{ readonly at: number; readonly text: string; readonly href?: string }> {
  const parts: { at: number; text: string; href?: string }[] = [];
  let end = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]/g)) {
    const href = match[0];
    if (match.index > end) parts.push({ at: end, text: text.slice(end, match.index) });
    const host = URL.canParse(href) ? new URL(href).hostname.replace(/^www\./, "") : href;
    parts.push({ at: match.index, text: href.length > 48 ? `${host}/…` : href, href });
    end = match.index + href.length;
  }
  if (end < text.length) parts.push({ at: end, text: text.slice(end) });
  return parts;
}

/** The fixed folders. `labelId` is Gmail's id for the folder, and null is the plain inbox. */
export const MAIL_FOLDERS = [
  { key: "inbox", name: "Inbox", labelId: null },
  { key: "starred", name: "Starred", labelId: "STARRED" },
  { key: "sent", name: "Sent", labelId: "SENT" },
  { key: "drafts", name: "Drafts", labelId: "DRAFT" },
  { key: "spam", name: "Spam", labelId: "SPAM" },
  { key: "trash", name: "Trash", labelId: "TRASH" },
] as const;
export type MailFolderKey = (typeof MAIL_FOLDERS)[number]["key"];

export const MAIL_PAGE_SIZE = 50;

/** "1 to 50" or "51 to 100 of 141". The total shows only when it is known. */
export function pagerText(pageIndex: number, rowCount: number, total?: number | null): string {
  if (rowCount === 0) return "";
  const from = pageIndex * MAIL_PAGE_SIZE + 1;
  const range = `${from} to ${from + rowCount - 1}`;
  return total == null ? range : `${range} of ${total}`;
}

/** "Dec 13, 9:02 AM" for the open message. */
export function formatMailFull(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  return at.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "me" when the mail went to this mailbox, otherwise the address line as written. */
export function recipientLabel(to: string, mailbox: string): string {
  return to.toLowerCase().includes(mailbox.toLowerCase()) ? "me" : to || "undisclosed recipients";
}
