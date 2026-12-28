import { WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as Mail from "./Mail.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

/** Mail calls of the app. `ws.ts` joins them with the calls of the other features. */
export const makeMailRpcHandlers = Effect.gen(function* () {
  const mail = yield* Mail.Mail;

  const handlers: FeatureRpcHandlers<`mail.${string}`> = {
    [WS_METHODS.mailMailboxes]: () => mail.mailboxes,
    [WS_METHODS.mailList]: (input) => mail.list(input),
    [WS_METHODS.mailThread]: (input) => mail.thread(input),
    [WS_METHODS.mailGoogleConnect]: () => mail.googleConnect,
    [WS_METHODS.mailCreateDraft]: (input) => mail.createDraft(input),
    [WS_METHODS.mailDiscardDraft]: (input) => mail.discardDraft(input),
    [WS_METHODS.mailSetAgentAccess]: (input) => mail.setAgentAccess(input),
    [WS_METHODS.mailRemoveMailbox]: (input) => mail.removeMailbox(input),
    [WS_METHODS.mailLabels]: (input) => mail.labels(input),
    [WS_METHODS.mailChange]: (input) => mail.change(input),
    [WS_METHODS.mailSend]: (input) => mail.send(input),
    [WS_METHODS.mailCreateLabel]: (input) => mail.createLabel(input),
    [WS_METHODS.mailCreateFilter]: (input) => mail.createFilter(input),
    [WS_METHODS.mailOriginal]: (input) => mail.original(input),
    [WS_METHODS.mailAttachment]: (input) => mail.attachment(input),
    [WS_METHODS.mailContacts]: (input) => mail.contacts(input),
    [WS_METHODS.mailAccountSettings]: (input) => mail.accountSettings(input),
    [WS_METHODS.mailSaveAccountSettings]: (input) => mail.saveAccountSettings(input),
  };
  return handlers;
});
