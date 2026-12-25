import {
  ProviderError,
  type ListMessagesInput,
  type MailReader,
  type MailSummary,
  type MailThreadMessage,
} from "@t3tools/mail-autopilot";

import { makeGmailRequest, type GmailRequestDeps } from "./gmailRequest.ts";
import { readBody, tidyText } from "./gmailBody.ts";
import { decodeWords, parseAddress } from "./gmailMime.ts";

const ME = "/gmail/v1/users/me";
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;
// `format=metadata` has no parts, so it cannot show an attachment. This asks for the file names of
// nested parts and leaves the bodies out.
const SUMMARY_FIELDS = encodeURIComponent(
  "id,threadId,labelIds,snippet,internalDate,payload(headers,filename,parts(filename,parts(filename,parts(filename,parts/filename))))",
);

type Json = Record<string, unknown>;

const obj = (value: unknown): Json =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Json) : {};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string => {
  if (typeof value !== "string") throw new ProviderError("transient", "unexpected gmail reply");
  return value;
};

const headerOf = (headers: unknown[], name: string): string => {
  for (const h of headers) {
    const o = obj(h);
    if (typeof o.name === "string" && o.name.toLowerCase() === name.toLowerCase()) {
      return typeof o.value === "string" ? o.value : "";
    }
  }
  return "";
};

const unescapeSnippet = (s: string): string => tidyText(s).replaceAll(/\s{2,}/g, " ");

/** The parts that carry a file name, in the same order as `filenames`. */
const fileParts = (part: Json, out: Json[] = []): Json[] => {
  if (typeof part.filename === "string" && part.filename !== "") out.push(part);
  for (const child of arr(part.parts)) fileParts(obj(child), out);
  return out;
};

/** "A <a@x>, \"B, C\" <b@x>" into one header per person. Commas inside quotes stay. */
const splitAddressList = (header: string): string[] =>
  (header.match(/(?:"[^"]*"|<[^>]*>|[^,])+/g) ?? []).map((s) => s.trim()).filter(Boolean);

const filenames = (part: Json, out: string[] = []): string[] => {
  if (typeof part.filename === "string" && part.filename !== "") out.push(part.filename);
  for (const child of arr(part.parts)) filenames(obj(child), out);
  return out;
};

const toSummary = (m: Json): MailSummary => {
  const payload = obj(m.payload);
  const headers = arr(payload.headers);
  const from = parseAddress(headerOf(headers, "From"));
  const labelIds = arr(m.labelIds).map(str);
  return {
    id: str(m.id),
    threadId: str(m.threadId),
    fromName: from.name,
    fromAddress: from.address,
    subject: decodeWords(headerOf(headers, "Subject")),
    snippet: unescapeSnippet(typeof m.snippet === "string" ? m.snippet : ""),
    // @effect-diagnostics-next-line globalDate:off
    date: new Date(Number(m.internalDate)).toISOString(),
    unread: labelIds.includes("UNREAD"),
    hasAttachment: filenames(payload).length > 0,
    labelIds,
  };
};

/** What changed in a mailbox since one history id. */
export interface MailDelta {
  readonly historyId: string;
  readonly messageIds: ReadonlySet<string>;
  readonly threadIds: ReadonlySet<string>;
}

/** One label with the counts Gmail keeps for it. `unread` counts conversations. */
export interface LabelCounts {
  readonly id: string;
  readonly name: string;
  readonly kind: "system" | "user";
  readonly unread: number;
  readonly total: number;
}

/** System labels that show a count in the folder column. */
const COUNTED_SYSTEM = new Set(["INBOX", "STARRED", "SENT", "DRAFT", "SPAM", "TRASH"]);
const MAX_LABELS = 60;
const count = (value: unknown): number => (typeof value === "number" ? value : 0);

/** The read side plus the two calls that keep a local copy of the inbox current. */
export interface GmailReader extends MailReader {
  /** `known` rows are reused, so only unseen messages cost a request. */
  listMessages(
    input: ListMessagesInput,
    known?: ReadonlyMap<string, MailSummary>,
  ): ReturnType<MailReader["listMessages"]>;
  currentHistoryId(): Promise<string>;
  /** User labels and the counted system folders, each with its counts. */
  listLabels(): Promise<readonly LabelCounts[]>;
  /** Null when Gmail no longer holds that history, so the caller must read the inbox again. */
  changesSince(historyId: string): Promise<MailDelta | null>;
  /** The message as Gmail stores it (RFC 822 text), for Show original. */
  rawMessage(id: string): Promise<string>;
  /** The file at `index` among the message's attachments, in `attachmentNames` order. */
  attachment(
    id: string,
    index: number,
  ): Promise<{ readonly name: string; readonly mimeType: string; readonly data: string }>;
  /** Everyone on the To and Cc lines of the last 50 sent messages. */
  sentRecipients(): Promise<readonly { readonly name: string; readonly address: string }[]>;
}

/** Gmail read side. Every call is a GET, and the request fence already refuses anything else. */
export const makeGmailReader = (deps: GmailRequestDeps): GmailReader => {
  const request = makeGmailRequest(deps);

  return {
    async currentHistoryId() {
      return str(obj(await request("GET", `${ME}/profile`)).historyId);
    },

    async listLabels() {
      const reply = obj(await request("GET", `${ME}/labels`));
      const wanted = arr(reply.labels)
        .map(obj)
        .filter((l) => l.type === "user" || COUNTED_SYSTEM.has(String(l.id)))
        .slice(0, MAX_LABELS);
      return Promise.all(
        wanted.map(async (l): Promise<LabelCounts> => {
          const id = str(l.id);
          const c = obj(await request("GET", `${ME}/labels/${encodeURIComponent(id)}`));
          return {
            id,
            name: str(l.name),
            kind: l.type === "user" ? "user" : "system",
            unread: count(c.threadsUnread),
            total: count(c.threadsTotal),
          };
        }),
      );
    },

    async changesSince(historyId) {
      const messageIds = new Set<string>();
      const threadIds = new Set<string>();
      let latest = historyId;
      let pageToken = "";
      try {
        do {
          const page = obj(
            await request(
              "GET",
              `${ME}/history?startHistoryId=${encodeURIComponent(historyId)}${pageToken}`,
            ),
          );
          for (const record of arr(page.history)) {
            for (const raw of arr(obj(record).messages)) {
              messageIds.add(str(obj(raw).id));
              threadIds.add(str(obj(raw).threadId));
            }
          }
          if (typeof page.historyId === "string") latest = page.historyId;
          pageToken =
            typeof page.nextPageToken === "string"
              ? `&pageToken=${encodeURIComponent(page.nextPageToken)}`
              : "";
        } while (pageToken);
      } catch (err) {
        if (err instanceof ProviderError && err.code === "not_found") return null;
        throw err;
      }
      return { historyId: latest, messageIds, threadIds };
    },

    async listMessages(input, known) {
      const limit = Math.min(Math.max(Math.trunc(input.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
      const params = [`maxResults=${limit}`];
      if (input.query) params.push(`q=${encodeURIComponent(input.query)}`);
      const labelId = input.labelId ?? (input.query ? undefined : "INBOX");
      if (labelId) params.push(`labelIds=${encodeURIComponent(labelId)}`);
      if (input.pageToken) params.push(`pageToken=${encodeURIComponent(input.pageToken)}`);
      const page = obj(await request("GET", `${ME}/messages?${params.join("&")}`));
      const ids = arr(page.messages).map((m) => str(obj(m).id));
      const messages = await Promise.all(
        ids.map(
          async (id) =>
            known?.get(id) ??
            toSummary(
              obj(
                await request(
                  "GET",
                  `${ME}/messages/${encodeURIComponent(id)}?format=full&fields=${SUMMARY_FIELDS}`,
                ),
              ),
            ),
        ),
      );
      return {
        messages,
        nextPageToken: typeof page.nextPageToken === "string" ? page.nextPageToken : null,
      };
    },

    async rawMessage(id) {
      const reply = obj(
        await request("GET", `${ME}/messages/${encodeURIComponent(id)}?format=raw`),
      );
      return Buffer.from(str(reply.raw), "base64url").toString("utf8");
    },

    async attachment(id, index) {
      const m = obj(await request("GET", `${ME}/messages/${encodeURIComponent(id)}?format=full`));
      const part = fileParts(obj(m.payload))[index];
      if (!part) throw new ProviderError("invalid", "no such attachment");
      const body = obj(part.body);
      const data =
        typeof body.data === "string"
          ? body.data
          : str(
              obj(
                await request(
                  "GET",
                  `${ME}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(str(body.attachmentId))}`,
                ),
              ).data,
            );
      return {
        name: str(part.filename),
        mimeType: typeof part.mimeType === "string" ? part.mimeType : "application/octet-stream",
        data,
      };
    },

    async sentRecipients() {
      const page = obj(await request("GET", `${ME}/messages?maxResults=50&labelIds=SENT`));
      const heads = await Promise.all(
        arr(page.messages).map(async (m) =>
          arr(
            obj(
              obj(
                await request(
                  "GET",
                  `${ME}/messages/${encodeURIComponent(str(obj(m).id))}?format=metadata&metadataHeaders=To&metadataHeaders=Cc`,
                ),
              ).payload,
            ).headers,
          ),
        ),
      );
      return heads.flatMap((h) =>
        [headerOf(h, "To"), headerOf(h, "Cc")].flatMap(splitAddressList).map(parseAddress),
      );
    },

    async getThread(threadId: string) {
      const thread = obj(
        await request("GET", `${ME}/threads/${encodeURIComponent(threadId)}?format=full`),
      );
      const messages = await Promise.all(
        arr(thread.messages).map(async (raw): Promise<MailThreadMessage> => {
          const m = obj(raw);
          const payload = obj(m.payload);
          const id = str(m.id);
          const body = await readBody(payload, async (attachmentId) =>
            str(
              obj(
                await request(
                  "GET",
                  `${ME}/messages/${encodeURIComponent(id)}/attachments/${encodeURIComponent(attachmentId)}`,
                ),
              ).data,
            ),
          );
          return {
            ...toSummary(m),
            to: decodeWords(headerOf(arr(payload.headers), "To")),
            bodyText: body.text,
            ...(body.html === "" ? {} : { bodyHtml: body.html }),
            attachmentNames: filenames(payload),
            ...(headerOf(arr(payload.headers), "Message-ID")
              ? { rfcMessageId: headerOf(arr(payload.headers), "Message-ID") }
              : {}),
            ...(headerOf(arr(payload.headers), "References")
              ? { references: headerOf(arr(payload.headers), "References") }
              : {}),
          };
        }),
      );
      return { id: str(thread.id), subject: messages[0]?.subject ?? "", messages };
    },
  };
};
