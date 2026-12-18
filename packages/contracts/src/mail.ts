import * as Schema from "effect/Schema";

import { IsoDateTime, TrimmedNonEmptyString } from "./baseSchemas.ts";

/** One connected mailbox. The sign-in itself never leaves the server. */
export const MailMailbox = Schema.Struct({ address: Schema.String });
export type MailMailbox = typeof MailMailbox.Type;

export const MailMailboxesResult = Schema.Struct({
  mailboxes: Schema.Array(MailMailbox),
  /** True only after the user let their agents read mail. */
  agentAccess: Schema.Boolean,
});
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
  /** Untrusted sender HTML. The client renders it only in a sandbox. */
  bodyHtml: Schema.optionalKey(Schema.String),
  attachmentNames: Schema.Array(Schema.String),
  rfcMessageId: Schema.optionalKey(Schema.String),
  references: Schema.optionalKey(Schema.String),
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
  /** Answer from the local copy of the inbox only, with no call to the provider. */
  cached: Schema.optionalKey(Schema.Boolean),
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

/** One reply draft. It is saved in the mailbox's Drafts folder and never sent. */
export const MailCreateDraftInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  threadId: TrimmedNonEmptyString,
  to: TrimmedNonEmptyString,
  subject: Schema.String,
  body: Schema.String,
});
export type MailCreateDraftInput = typeof MailCreateDraftInput.Type;

export const MailCreateDraftResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  draftId: Schema.optionalKey(Schema.String),
});
export type MailCreateDraftResult = typeof MailCreateDraftResult.Type;

export const MailDiscardDraftInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  draftId: TrimmedNonEmptyString,
});
export type MailDiscardDraftInput = typeof MailDiscardDraftInput.Type;

export const MailDiscardDraftResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
});
export type MailDiscardDraftResult = typeof MailDiscardDraftResult.Type;

/** What an agent may do to one message. Nothing here deletes for good or sends. */
export const MailChangeAction = Schema.Literals([
  "read",
  "unread",
  "archive",
  "trash",
  "label",
  "unlabel",
]);
export type MailChangeAction = typeof MailChangeAction.Type;

export const MailChangeInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  messageId: TrimmedNonEmptyString,
  action: MailChangeAction,
  /** Needed for `label` and `unlabel`. A custom label name, never a system label. */
  label: Schema.optionalKey(Schema.String),
});
export type MailChangeInput = typeof MailChangeInput.Type;

export const MailChangeResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
});
export type MailChangeResult = typeof MailChangeResult.Type;

/** What the person using the Mail tab may do. Agents get only `MailChangeAction`. */
export const MailUserChangeAction = Schema.Literals([
  ...MailChangeAction.literals,
  "star",
  "unstar",
  "spam",
  // Moves mail out of Spam or Trash back to the Inbox. Agents cannot restore.
  "inbox",
  "important",
  "unimportant",
]);
export type MailUserChangeAction = typeof MailUserChangeAction.Type;

export const MailUserChangeInput = Schema.Struct({
  ...MailChangeInput.fields,
  action: MailUserChangeAction,
});
export type MailUserChangeInput = typeof MailUserChangeInput.Type;

/** One label with its counts. Both counts are conversations. */
export const MailLabelView = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: Schema.Literals(["system", "user"]),
  unread: Schema.Number,
  total: Schema.Number,
});
export type MailLabelView = typeof MailLabelView.Type;

export const MailLabelsInput = Schema.Struct({ mailbox: TrimmedNonEmptyString });
export type MailLabelsInput = typeof MailLabelsInput.Type;

export const MailLabelsResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  labels: Schema.Array(MailLabelView),
});
export type MailLabelsResult = typeof MailLabelsResult.Type;

/** One message a person wrote in the Mail tab. Only the web client can ask for this. */
export const MailSendInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  /** One or more plain addresses, separated by commas. */
  to: Schema.String,
  cc: Schema.optionalKey(Schema.String),
  subject: Schema.String,
  body: Schema.String,
  /** Set on a reply, so the message joins the conversation. */
  threadId: Schema.optionalKey(Schema.String),
  /** The `Message-ID` and `References` of the message being answered. */
  inReplyTo: Schema.optionalKey(Schema.String),
  references: Schema.optionalKey(Schema.String),
  /** One emoji. Sends a Gmail reaction to the message in `inReplyTo` instead of a text reply. */
  reaction: Schema.optionalKey(Schema.String),
});
export type MailSendInput = typeof MailSendInput.Type;

export const MailSendResult = Schema.Struct({ ok: Schema.Boolean, message: Schema.String });
export type MailSendResult = typeof MailSendResult.Type;

export const MailSetAgentAccessInput = Schema.Struct({ allowed: Schema.Boolean });
export type MailSetAgentAccessInput = typeof MailSetAgentAccessInput.Type;

export const MailRemoveMailboxInput = Schema.Struct({ mailbox: TrimmedNonEmptyString });
export type MailRemoveMailboxInput = typeof MailRemoveMailboxInput.Type;

export const MailSettingResult = Schema.Struct({ ok: Schema.Boolean, message: Schema.String });
export type MailSettingResult = typeof MailSettingResult.Type;

/** A new user label. Only the web client asks for this. */
export const MailCreateLabelInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  name: TrimmedNonEmptyString,
});
export type MailCreateLabelInput = typeof MailCreateLabelInput.Type;

/** What a Gmail filter does to new mail from one sender. `trash` is Block. */
export const MailFilterAction = Schema.Literals(["trash", "archive", "read", "star", "important"]);
export type MailFilterAction = typeof MailFilterAction.Type;

/** A Gmail filter on one sender. Only the web client asks for this. */
export const MailCreateFilterInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  from: TrimmedNonEmptyString,
  action: MailFilterAction,
});
export type MailCreateFilterInput = typeof MailCreateFilterInput.Type;

/** One message as Gmail stores it, for Show original and Download message. */
export const MailOriginalInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  messageId: TrimmedNonEmptyString,
});
export type MailOriginalInput = typeof MailOriginalInput.Type;

export const MailOriginalResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  raw: Schema.String,
});
export type MailOriginalResult = typeof MailOriginalResult.Type;

/** One attachment of a message, by its place among the message's files. */
export const MailAttachmentInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  messageId: TrimmedNonEmptyString,
  index: Schema.Int,
});
export type MailAttachmentInput = typeof MailAttachmentInput.Type;

export const MailAttachmentResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  /** The file as base64url. */
  data: Schema.String,
});
export type MailAttachmentResult = typeof MailAttachmentResult.Type;

export const MailContactsInput = Schema.Struct({ mailbox: TrimmedNonEmptyString });
export type MailContactsInput = typeof MailContactsInput.Type;

/** People this mailbox wrote to or heard from lately, for recipient suggestions. */
export const MailContactsResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  contacts: Schema.Array(Schema.Struct({ name: Schema.String, address: Schema.String })),
});
export type MailContactsResult = typeof MailContactsResult.Type;

/** The signature and vacation reply, as saved in Gmail. */
export const MailAccountSettings = Schema.Struct({
  /** Gmail keeps the signature as HTML. The client shows and edits it as text. */
  signatureHtml: Schema.String,
  vacationOn: Schema.Boolean,
  vacationSubject: Schema.String,
  vacationText: Schema.String,
});
export type MailAccountSettings = typeof MailAccountSettings.Type;

export const MailAccountSettingsInput = Schema.Struct({ mailbox: TrimmedNonEmptyString });
export type MailAccountSettingsInput = typeof MailAccountSettingsInput.Type;

export const MailAccountSettingsResult = Schema.Struct({
  ok: Schema.Boolean,
  message: Schema.String,
  settings: Schema.optionalKey(MailAccountSettings),
});
export type MailAccountSettingsResult = typeof MailAccountSettingsResult.Type;

export const MailSaveAccountSettingsInput = Schema.Struct({
  mailbox: TrimmedNonEmptyString,
  /** Plain text. The server turns it into HTML for Gmail. */
  signature: Schema.String,
  vacationOn: Schema.Boolean,
  vacationSubject: Schema.String,
  vacationText: Schema.String,
});
export type MailSaveAccountSettingsInput = typeof MailSaveAccountSettingsInput.Type;
