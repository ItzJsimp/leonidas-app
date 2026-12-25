import type {
  MailSummaryView,
  MailThreadMessageView,
  MailUserChangeAction,
} from "@t3tools/contracts";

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

/** One line, with a single prefix such as `Re:` in front. The subject comes from the sender. */
function prefixedSubject(prefix: "Re" | "Fwd", subject: string): string {
  const line = subject
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
    .trim()
    .slice(0, MAX_SUBJECT);
  if (line === "") return `${prefix}: (no subject)`;
  return new RegExp(`^${prefix}:`, "i").test(line) ? line : `${prefix}: ${line}`;
}

const replySubject = (subject: string): string => prefixedSubject("Re", subject);

/** Who to answer and under what subject: the last message not from this mailbox, or the first. */
export function replyDraftFor<M extends { readonly fromAddress: string }>(
  mailbox: string,
  subject: string,
  messages: ReadonlyArray<M>,
): { readonly to: string; readonly subject: string; readonly target: M | undefined } {
  const own = mailbox.trim().toLowerCase();
  const target =
    messages.toReversed().find((m) => m.fromAddress.trim().toLowerCase() !== own) ?? messages[0];
  return { to: target?.fromAddress ?? "", subject: replySubject(subject), target };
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

/** The fixed folders, by Gmail label id. The inbox is the plain list with no label filter. */
export const MAIL_FOLDERS = [
  { id: "INBOX", name: "Inbox" },
  { id: "STARRED", name: "Starred" },
  { id: "SENT", name: "Sent" },
  { id: "DRAFT", name: "Drafts" },
  { id: "SPAM", name: "Spam" },
  { id: "TRASH", name: "Trash" },
] as const;

/**
 * "1 to 40" or "41 to 80 of 141", counted in conversations as Gmail does. `before` is the number
 * of conversations on the earlier pages. The total shows only when it is known.
 */
export function pagerText(before: number, rowCount: number, total?: number | null): string {
  if (rowCount === 0) return "";
  const range = `${before + 1} to ${before + rowCount}`;
  return total == null ? range : `${range} of ${total}`;
}

/** The triage buttons for one folder. Spam and Trash can send mail back to the Inbox. */
export function triageActions(
  folder: string,
): ReadonlyArray<{ readonly action: MailUserChangeAction; readonly label: string }> {
  if (folder === "TRASH") return [{ action: "inbox", label: "Move to inbox" }];
  if (folder === "SPAM") {
    return [
      { action: "inbox", label: "Not spam" },
      { action: "trash", label: "Delete" },
    ];
  }
  return [
    { action: "archive", label: "Archive" },
    { action: "spam", label: "Report spam" },
    { action: "trash", label: "Delete" },
  ];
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

export interface MailGroup {
  readonly threadId: string;
  /** The newest message in the group, which the row shows. */
  readonly latest: MailSummaryView;
  readonly ids: ReadonlyArray<string>;
  readonly unreadIds: ReadonlyArray<string>;
  readonly starredIds: ReadonlyArray<string>;
  readonly labelIds: ReadonlyArray<string>;
  readonly hasAttachment: boolean;
}

/**
 * One row per conversation, as Gmail shows. Rows come newest first, so the first message of a
 * thread is its latest. shortcut: only the messages on this page are grouped, so a thread that
 * spans pages shows a smaller count. Upgrade to threads.list when that matters.
 */
export function groupByThread(rows: ReadonlyArray<MailSummaryView>): ReadonlyArray<MailGroup> {
  const groups = new Map<string, MailSummaryView[]>();
  for (const row of rows) {
    const bucket = groups.get(row.threadId);
    if (bucket) bucket.push(row);
    else groups.set(row.threadId, [row]);
  }
  return Array.from(groups.entries(), ([threadId, members]) => ({
    threadId,
    latest: members[0]!,
    ids: members.map((m) => m.id),
    unreadIds: members.filter((m) => m.unread).map((m) => m.id),
    starredIds: members.filter((m) => m.labelIds.includes("STARRED")).map((m) => m.id),
    labelIds: [...new Set(members.flatMap((m) => m.labelIds))],
    hasAttachment: members.some((m) => m.hasAttachment),
  }));
}

/** The messages one action reaches. Star marks the newest message, as Gmail does. */
export function changeTargets(
  group: MailGroup,
  action: MailUserChangeAction,
): ReadonlyArray<string> {
  switch (action) {
    case "star":
      return [group.latest.id];
    case "unstar":
      return group.starredIds;
    case "read":
      return group.unreadIds;
    default:
      return group.ids;
  }
}

/** What the compose window starts with. */
export interface ComposeFields {
  readonly to: string;
  readonly cc: string;
  readonly subject: string;
  readonly body: string;
  readonly threadId?: string;
  readonly inReplyTo?: string;
  readonly references?: string;
  /** A line under the fields, for example that attachments are not included. */
  readonly hint?: string;
  /** One emoji: send a Gmail reaction to `inReplyTo` instead of a text reply. */
  readonly reaction?: string;
}

export const BLANK_COMPOSE: ComposeFields = { to: "", cc: "", subject: "", body: "" };

type Original = Pick<
  MailThreadMessageView,
  | "fromName"
  | "fromAddress"
  | "date"
  | "to"
  | "subject"
  | "bodyText"
  | "snippet"
  | "attachmentNames"
> &
  Partial<Pick<MailThreadMessageView, "rfcMessageId" | "references">>;

const bodyOf = (m: Original) => (m.bodyText || m.snippet).trim();

/** A reply to the message another person sent last, with the thread and message ids it needs. */
export function replyFields(
  mailbox: string,
  subject: string,
  messages: ReadonlyArray<Original>,
  threadId: string,
): ComposeFields {
  const { to, subject: re, target } = replyDraftFor(mailbox, subject, messages);
  const quoted = target
    ? `\n\nOn ${formatMailFull(target.date)}, ${senderLabel(target.fromName, target.fromAddress)} wrote:\n${bodyOf(
        target,
      )
        .split("\n")
        .map((line) => `> ${line}`)
        .join("\n")}`
    : "";
  return {
    ...BLANK_COMPOSE,
    to,
    subject: re,
    body: quoted,
    threadId,
    ...(target?.rfcMessageId ? { inReplyTo: target.rfcMessageId } : {}),
    ...(target?.references ? { references: target.references } : {}),
  };
}

/** A forward of the last message. A forward starts a new conversation, so it has no thread. */
export function forwardFields(subject: string, messages: ReadonlyArray<Original>): ComposeFields {
  const last = messages.at(-1);
  if (!last) return { ...BLANK_COMPOSE, subject: prefixedSubject("Fwd", subject) };
  const lines = [
    "",
    "",
    "---------- Forwarded message ---------",
    `From: ${senderLabel(last.fromName, last.fromAddress)} <${last.fromAddress}>`,
    `Date: ${formatMailFull(last.date)}`,
    `Subject: ${last.subject}`,
    `To: ${last.to}`,
    "",
    bodyOf(last),
  ];
  return {
    ...BLANK_COMPOSE,
    subject: prefixedSubject("Fwd", subject),
    body: lines.join("\n"),
    ...(last.attachmentNames.length > 0 ? { hint: "Attachments are not included." } : {}),
  };
}

/** Starts the delay before a send goes out. Returns the call that stops it. */
export function queueSend(run: () => void, ms: number): () => void {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}

/** The Undo window after Send. */
export const UNDO_MS = 5_000;

const CODE_WORDS =
  /\b(code|passcode|verification|verify|one[- ]time|otp|pin|log ?in|sign[- ]in)\b/i;
// 4 to 8 digits, "123-456", or 6 to 8 capitals with at least one digit and one letter.
const CODE =
  /(?<![\w-])(\d{3}[- ]\d{3}|\d{4,8}|(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,8})(?![\w-])/g;

/** A date or a copyright line holds a year, not a code, unless "code" or "code is" comes just before it. */
const YEAR = /^(?:19|20)\d{2}$/;
const CODE_BEFORE = /\b(?:code|passcode|otp|pin)(?:\s+is)?\s*:?\s*$/i;

/** A one-time code near a word like "code" or "verify", subject first. Null when there is none. */
export function findCode(subject: string, text: string): string | null {
  for (const source of [subject, text.slice(0, 3000)]) {
    if (!CODE_WORDS.test(source)) continue;
    for (const match of source.matchAll(CODE)) {
      if (YEAR.test(match[0]) && !CODE_BEFORE.test(source.slice(0, match.index))) continue;
      const near = source.slice(Math.max(0, match.index - 60), match.index + match[0].length + 60);
      if (CODE_WORDS.test(near)) return match[0].replaceAll(/[- ]/g, "");
    }
  }
  return null;
}

export interface SearchFields {
  readonly from: string;
  readonly to: string;
  readonly subject: string;
  readonly words: string;
  readonly without: string;
  readonly hasAttachment: boolean;
  /** A Gmail age such as "7d", or "" for any time. */
  readonly within: string;
}

export const BLANK_SEARCH: SearchFields = {
  from: "",
  to: "",
  subject: "",
  words: "",
  without: "",
  hasAttachment: false,
  within: "",
};

/** Gmail search text for the search options form. */
export function searchQuery(f: SearchFields): string {
  const group = (op: string, value: string) => {
    const v = value.trim();
    return v === "" ? "" : /\s/.test(v) ? `${op}:(${v})` : `${op}:${v}`;
  };
  const without = f.without.trim();
  return [
    group("from", f.from),
    group("to", f.to),
    group("subject", f.subject),
    f.words.trim(),
    without === "" ? "" : `-{${without}}`,
    f.hasAttachment ? "has:attachment" : "",
    f.within === "" ? "" : `newer_than:${f.within}`,
  ]
    .filter((part) => part !== "")
    .join(" ");
}

export interface MailContact {
  readonly name: string;
  readonly address: string;
}

/** Up to 6 people whose name or address starts with the word being typed after the last comma. */
export function recipientSuggestions(
  field: string,
  contacts: ReadonlyArray<MailContact>,
): ReadonlyArray<MailContact> {
  const word = (field.split(",").at(-1) ?? "").trim().toLowerCase();
  if (word.length < 2) return [];
  const chosen = new Set(field.split(",").map((part) => part.trim().toLowerCase()));
  return contacts
    .filter(
      (c) =>
        !chosen.has(c.address) &&
        (c.address.startsWith(word) ||
          c.name
            .toLowerCase()
            .split(/\s+/)
            .some((part) => part.startsWith(word))),
    )
    .slice(0, 6);
}

/** Replaces the word being typed with the chosen address and starts the next one. */
export function applyRecipient(field: string, address: string): string {
  const done = field
    .split(",")
    .slice(0, -1)
    .map((part) => part.trim())
    .filter(Boolean);
  return `${[...done, address].join(", ")}, `;
}

const PICTURE = /^image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)$/i;

/** How the reader can show an attachment in the app, or null when it only saves. */
export function previewKind(mimeType: string, name: string): "image" | "pdf" | null {
  // Senders often label files application/octet-stream, so the name decides too.
  if (/^application\/pdf$/i.test(mimeType) || /\.pdf$/i.test(name)) return "pdf";
  if (PICTURE.test(mimeType) || /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(name)) return "image";
  return null;
}

/**
 * Unread inbox mail not seen before, newest first. The first look only learns what is there:
 * mail that was waiting before the watcher started never alerts.
 */
export function newUnread(
  seen: Set<string> | null,
  messages: ReadonlyArray<MailSummaryView>,
): { readonly seen: Set<string>; readonly fresh: ReadonlyArray<MailSummaryView> } {
  const next = new Set(seen ?? []);
  const fresh: MailSummaryView[] = [];
  for (const m of messages) {
    if (next.has(m.id)) continue;
    next.add(m.id);
    if (seen !== null && m.unread) fresh.push(m);
  }
  return { seen: next, fresh };
}
