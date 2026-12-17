/** One line of the inbox list. No body: bodies load per thread. */
export interface MailSummary {
  readonly id: string;
  readonly threadId: string;
  readonly fromName: string;
  readonly fromAddress: string;
  readonly subject: string;
  readonly snippet: string;
  /** ISO 8601, from the provider's receive time. */
  readonly date: string;
  readonly unread: boolean;
  readonly hasAttachment: boolean;
  /** Provider label ids, for example `INBOX` and `STARRED`. */
  readonly labelIds: readonly string[];
}

export interface MailThreadMessage extends MailSummary {
  readonly to: string;
  /** Readable text. Raw encoded payloads never reach the client. */
  readonly bodyText: string;
  /** The sender's HTML with inline pictures filled in. Untrusted: render only in a sandbox. */
  readonly bodyHtml?: string;
  readonly attachmentNames: readonly string[];
  /** The message's own `Message-ID` header, so a reply can point at it. */
  readonly rfcMessageId?: string;
  /** The `References` header, so a reply keeps the chain. */
  readonly references?: string;
}

export interface MailThread {
  readonly id: string;
  readonly subject: string;
  readonly messages: readonly MailThreadMessage[];
}

export interface ListMessagesInput {
  /** Provider search text, for example `from:brand newer_than:7d`. */
  readonly query?: string;
  /** One label id. Defaults to `INBOX` when no query is given. */
  readonly labelId?: string;
  readonly pageToken?: string;
  /** 1 to 50. Defaults to 25. */
  readonly limit?: number;
}

export interface ListMessagesResult {
  readonly messages: readonly MailSummary[];
  /** Null on the last page. */
  readonly nextPageToken: string | null;
}

/** Read side of a mailbox for the Mail tab and for agents. It has no call that changes mail. */
export interface MailReader {
  listMessages(input: ListMessagesInput): Promise<ListMessagesResult>;
  getThread(threadId: string): Promise<MailThread>;
}
