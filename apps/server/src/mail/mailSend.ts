// @effect-diagnostics globalFetch:off globalTimers:off - the Gmail adapters are promise based and take fetch and sleep as injected values.
/**
 * The one place Leonidas delivers mail, and only for a person: the web client's send call reaches it
 * through `Mail.send`. Agents, the autopilot and every MCP tool have no path here. This module owns
 * a single Gmail route, and `mailAutopilot` keeps its own list, which has no delivery route.
 */
import { ProviderError } from "@t3tools/mail-autopilot";

import { type GmailRequestDeps, makeGmailRequest } from "../mailAutopilot/gmailRequest.ts";
import { encodeWord } from "../mailAutopilot/gmailMime.ts";

/** The only call this module makes. */
export const DELIVERY_ROUTE = /^POST \/gmail\/v1\/users\/me\/messages\/send$/;
const PATH = "/gmail/v1/users/me/messages/send";

export interface OutgoingMessage {
  /** Plain addresses, separated by commas. */
  readonly to: string;
  readonly cc?: string | undefined;
  readonly subject: string;
  readonly body: string;
  readonly threadId?: string | undefined;
  readonly inReplyTo?: string | undefined;
  readonly references?: string | undefined;
  /** One emoji: a Gmail reaction to the message in `inReplyTo`. `body` is then unused. */
  readonly reaction?: string | undefined;
}

const MAX_RECIPIENTS = 20;
const MAX_SUBJECT = 998;
// One plain ASCII address: no name, no angle brackets, no quotes, no spaces.
const ADDRESS = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
// Controls (including CR and LF), the Unicode line separators and bidirectional controls.
const FORBIDDEN = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
// A message id as written in a header: <id> with no spaces.
const MESSAGE_ID = /^<[^<>\s]+>$/;

const invalid = (why: string) => new ProviderError("invalid", why);

/** The addresses in a recipient field, or throws `invalid`. An empty field gives none. */
export const parseRecipients = (field: string | undefined, label: string): string[] => {
  const text = field?.trim() ?? "";
  if (text === "") return [];
  const list = text.split(",").map((part) => part.trim());
  if (list.length > MAX_RECIPIENTS) throw invalid(`${label} has too many recipients`);
  for (const address of list) {
    if (FORBIDDEN.test(address) || !ADDRESS.test(address)) {
      throw invalid(`${label} must be plain addresses separated by commas`);
    }
  }
  return list;
};

/** Throws `invalid` with a short reason when the message is not safe or not complete. */
export const assertOutgoing = (m: OutgoingMessage): void => {
  if (parseRecipients(m.to, "to").length === 0) throw invalid("to needs an address");
  parseRecipients(m.cc, "cc");
  if (FORBIDDEN.test(m.subject) || m.subject.length > MAX_SUBJECT) {
    throw invalid("subject must be one short line");
  }
  if (m.inReplyTo !== undefined && !MESSAGE_ID.test(m.inReplyTo)) {
    throw invalid("reply reference is not a message id");
  }
  for (const id of m.references?.split(/\s+/).filter(Boolean) ?? []) {
    if (!MESSAGE_ID.test(id)) throw invalid("reply references are not message ids");
  }
  if (m.threadId !== undefined && !/^[A-Za-z0-9_-]+$/.test(m.threadId)) {
    throw invalid("thread id is not valid");
  }
  if (m.reaction !== undefined) {
    if (m.inReplyTo === undefined) throw invalid("a reaction needs the message it answers");
    if (!REACTION.test(m.reaction)) throw invalid("a reaction must be one emoji");
  }
};

// One emoji, with skin tone or joiner pieces. Nothing else fits.
const REACTION =
  /^(?=.{1,16}$)\p{Extended_Pictographic}(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f)*$/u;

const base64Lines = (text: string): string =>
  Buffer.from(text, "utf8")
    .toString("base64")
    .replaceAll(/(.{76})/g, "$1\r\n");

/** Gmail's reaction format: a JSON part, with text and HTML for other mail apps. */
const reactionBody = (emoji: string): { readonly type: string; readonly body: string } => {
  const boundary = "leonidas-reaction";
  const part = (type: string, text: string) =>
    [
      `--${boundary}`,
      `Content-Type: ${type}; charset=UTF-8`,
      "Content-Transfer-Encoding: base64",
      "",
      base64Lines(text),
    ].join("\r\n");
  return {
    type: `multipart/alternative; boundary="${boundary}"`,
    body: [
      part("text/plain", `Reacted ${emoji}`),
      part("text/vnd.google.email-reaction+json", JSON.stringify({ version: 1, emoji })),
      part("text/html", `<p>Reacted ${emoji}</p>`),
      `--${boundary}--`,
    ].join("\r\n"),
  };
};

/** A plain text RFC 822 message as base64url. The caller has already run `assertOutgoing`. */
export const buildRawMessage = (m: OutgoingMessage): string => {
  const cc = parseRecipients(m.cc, "cc");
  const references = [...(m.references?.split(/\s+/).filter(Boolean) ?? [])];
  if (m.inReplyTo !== undefined && !references.includes(m.inReplyTo)) references.push(m.inReplyTo);
  const content =
    m.reaction === undefined
      ? { type: "text/plain; charset=UTF-8", body: base64Lines(m.body) }
      : reactionBody(m.reaction);
  const head = [
    `To: ${parseRecipients(m.to, "to").join(", ")}`,
    ...(cc.length > 0 ? [`Cc: ${cc.join(", ")}`] : []),
    `Subject: ${encodeWord(m.subject)}`,
    ...(m.inReplyTo === undefined ? [] : [`In-Reply-To: ${m.inReplyTo}`]),
    ...(references.length > 0 ? [`References: ${references.join(" ")}`] : []),
    "MIME-Version: 1.0",
    `Content-Type: ${content.type}`,
    ...(m.reaction === undefined ? ["Content-Transfer-Encoding: base64"] : []),
  ];
  return Buffer.from([...head, "", content.body].join("\r\n"), "utf8").toString("base64url");
};

export interface MailSender {
  deliver(message: OutgoingMessage): Promise<void>;
}

export const makeMailSender = (deps: GmailRequestDeps): MailSender => {
  // No retries: a server error may come after Gmail accepted the message, and a retry would send it twice.
  const request = makeGmailRequest({ ...deps, maxRetries: 0 }, [DELIVERY_ROUTE]);
  return {
    async deliver(message) {
      assertOutgoing(message);
      await request("POST", PATH, {
        raw: buildRawMessage(message),
        ...(message.threadId === undefined ? {} : { threadId: message.threadId }),
      });
    },
  };
};
