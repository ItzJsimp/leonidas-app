import * as Schema from "effect/Schema";

import { IsoDateTime, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** One connected mailbox. The sign-in itself never leaves the server. */
export const MailMailbox = Schema.Struct({ address: Schema.String });
export type MailMailbox = typeof MailMailbox.Type;

export const MailMailboxesResult = Schema.Struct({ mailboxes: Schema.Array(MailMailbox) });
export type MailMailboxesResult = typeof MailMailboxesResult.Type;

export const MailSummaryView = Schema.Struct({
  id: Schema.String,
  threadId: Schema.String,
  fromName: Schema.String,
  fromAddress: Schema.String,
  subject: Schema.String,
  snippet: Schema.String,
  date: IsoDateTime,
  unread: Schema.Boolean,
  hasAttachment: Schema.Boolean,
  labelIds: Schema.Array(Schema.String),
});
export type MailSummaryView = typeof MailSummaryView.Type;

export const MailThreadMessageView = Schema.Struct({
  ...MailSummaryView.fields,
  to: Schema.String,
  bodyText: Schema.String,
  attachmentNames: Schema.Array(Schema.String),
});
export type MailThreadMessageView = typeof MailThreadMessageView.Type;

export const MailThreadView = Schema.Struct({
  id: Schema.String,
  subject: Schema.String,
  messages: Schema.Array(MailThreadMessageView),
});
export type MailThreadView = typeof MailThreadView.Type;

export const MailListInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  query: Schema.optionalKey(Schema.String),
  labelId: Schema.optionalKey(Schema.String),
  pageToken: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Number),
});
export type MailListInput = typeof MailListInput.Type;

/** Failures come back as `ok: false` with plain words, like the calendar results. */
export const MailListResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  messages: Schema.Array(MailSummaryView),
  nextPageToken: Schema.NullOr(Schema.String),
});
export type MailListResult = typeof MailListResult.Type;

export const MailThreadInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  threadId: TrimmedNonEmptyString,
});
export type MailThreadInput = typeof MailThreadInput.Type;

export const MailThreadResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  thread: Schema.optionalKey(MailThreadView),
});
export type MailThreadResult = typeof MailThreadResult.Type;

export const MailGoogleConnectResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  mailbox: Schema.optionalKey(Schema.String),
});
export type MailGoogleConnectResult = typeof MailGoogleConnectResult.Type;
