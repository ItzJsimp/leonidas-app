import {
  ProviderError,
  type ListMessagesInput,
  type MailReader,
  type MailSummary,
  type MailThreadMessage,
} from "@t3tools/mail-autopilot";

import { makeGmailRequest, type GmailRequestDeps } from "./gmailRequest.ts";
import { decodeWords, parseAddress } from "./gmailMime.ts";

const ME = "/gmail/v1/users/me";
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 50;
const META_HEADERS = "metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject";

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

const unescapeSnippet = (s: string): string =>
  s
    .replaceAll("&#39;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    // Newsletters pad the preview with invisible characters. Drop them and collapse the gaps.
    .replaceAll(/͏|[­​-‏⁠﻿]/g, "")
    .replaceAll(/\s{2,}/g, " ")
    .trim();

const decode = (data: unknown): string =>
  typeof data === "string" ? Buffer.from(data, "base64url").toString("utf8") : "";

// shortcut: tag strip, not a real HTML parser. Upgrade when the viewer renders sanitized HTML.
const htmlToText = (html: string): string =>
  html
    .replaceAll(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replaceAll(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replaceAll(/<[^>]+>/g, "")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();

/** Prefers text/plain. Falls back to stripped text/html. Attachments are skipped. */
const bodyText = (payload: Json): string => {
  const found: { plain: string; html: string } = { plain: "", html: "" };
  const walk = (part: Json): void => {
    if (typeof part.filename === "string" && part.filename !== "") return;
    const data = decode(obj(part.body).data);
    if (part.mimeType === "text/plain" && found.plain === "") found.plain = data;
    else if (part.mimeType === "text/html" && found.html === "") found.html = data;
    for (const child of arr(part.parts)) walk(obj(child));
  };
  walk(payload);
  return found.plain !== "" ? found.plain.trim() : htmlToText(found.html);
};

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

/** Gmail read side. Every call is a GET, and the request fence already refuses anything else. */
export const makeGmailReader = (deps: GmailRequestDeps): MailReader => {
  const request = makeGmailRequest(deps);

  return {
    async listMessages(input: ListMessagesInput) {
      const limit = Math.min(Math.max(Math.trunc(input.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
      const params = [`maxResults=${limit}`];
      if (input.query) params.push(`q=${encodeURIComponent(input.query)}`);
      const labelId = input.labelId ?? (input.query ? undefined : "INBOX");
      if (labelId) params.push(`labelIds=${encodeURIComponent(labelId)}`);
      if (input.pageToken) params.push(`pageToken=${encodeURIComponent(input.pageToken)}`);
      const page = obj(await request("GET", `${ME}/messages?${params.join("&")}`));
      const ids = arr(page.messages).map((m) => str(obj(m).id));
      const messages = await Promise.all(
        ids.map(async (id) =>
          toSummary(
            obj(
              await request(
                "GET",
                `${ME}/messages/${encodeURIComponent(id)}?format=metadata&${META_HEADERS}`,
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

    async getThread(threadId: string) {
      const thread = obj(
        await request("GET", `${ME}/threads/${encodeURIComponent(threadId)}?format=full`),
      );
      const messages = arr(thread.messages).map((raw): MailThreadMessage => {
        const m = obj(raw);
        const payload = obj(m.payload);
        return {
          ...toSummary(m),
          to: decodeWords(headerOf(arr(payload.headers), "To")),
          bodyText: bodyText(payload),
          attachmentNames: filenames(payload),
        };
      });
      return { id: str(thread.id), subject: messages[0]?.subject ?? "", messages };
    },
  };
};
