// @effect-diagnostics globalFetch:off globalTimers:off - the Gmail adapters are promise based and take fetch and sleep as injected values.
/**
 * Gmail settings: filters (Block, Filter messages like this), the signature and the vacation reply.
 * Only the web client reaches this, through `Mail`. Agents have no path here. This module owns
 * only the settings routes.
 */
import type { MailAccountSettings, MailFilterAction } from "@t3tools/contracts";
import { ProviderError } from "@t3tools/mail-autopilot";

import { type GmailRequestDeps, makeGmailRequest } from "../mailAutopilot/gmailRequest.ts";

export const FILTER_ROUTE = /^POST \/gmail\/v1\/users\/me\/settings\/filters$/;
const SETTINGS_ROUTES = [
  FILTER_ROUTE,
  /^(GET|PUT) \/gmail\/v1\/users\/me\/settings\/vacation$/,
  /^(GET|PUT) \/gmail\/v1\/users\/me\/settings\/sendAs\/[^/]+$/,
];
const ME = "/gmail/v1/users/me";
const PATH = "/gmail/v1/users/me/settings/filters";
// One plain address or a domain such as "@shop.example". No search operators.
const SENDER = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]*@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

/** The label changes a filter makes on new mail. */
export const filterActionFor = (
  action: MailFilterAction,
): { readonly addLabelIds: string[]; readonly removeLabelIds: string[] } => {
  switch (action) {
    case "trash":
      return { addLabelIds: ["TRASH"], removeLabelIds: ["INBOX"] };
    case "archive":
      return { addLabelIds: [], removeLabelIds: ["INBOX"] };
    case "read":
      return { addLabelIds: [], removeLabelIds: ["UNREAD"] };
    case "star":
      return { addLabelIds: ["STARRED"], removeLabelIds: [] };
    case "important":
      return { addLabelIds: ["IMPORTANT"], removeLabelIds: [] };
  }
};

/** Signature text as Gmail HTML: escaped, with line breaks kept. */
export const signatureHtml = (text: string): string =>
  text
    .trim()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll(/\r?\n/g, "<br>");

export interface MailFilters {
  create(from: string, action: MailFilterAction): Promise<void>;
  read(mailbox: string): Promise<MailAccountSettings>;
  save(
    mailbox: string,
    signature: string,
    vacation: Omit<MailAccountSettings, "signatureHtml">,
  ): Promise<void>;
}

export const makeMailFilters = (deps: GmailRequestDeps): MailFilters => {
  const request = makeGmailRequest(deps, SETTINGS_ROUTES);
  const sendAs = (mailbox: string) => `${ME}/settings/sendAs/${encodeURIComponent(mailbox)}`;
  const field = (o: unknown, key: string): unknown =>
    typeof o === "object" && o !== null ? (o as Record<string, unknown>)[key] : undefined;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    async create(from, action) {
      if (!SENDER.test(from)) throw new ProviderError("invalid", "from must be one address");
      await request("POST", PATH, { criteria: { from }, action: filterActionFor(action) });
    },
    async read(mailbox) {
      const [me, vacation] = await Promise.all([
        request("GET", sendAs(mailbox)),
        request("GET", `${ME}/settings/vacation`),
      ]);
      return {
        signatureHtml: text(field(me, "signature")),
        vacationOn: field(vacation, "enableAutoReply") === true,
        vacationSubject: text(field(vacation, "responseSubject")),
        vacationText: text(field(vacation, "responseBodyPlainText")),
      };
    },
    async save(mailbox, signature, vacation) {
      await request("PUT", sendAs(mailbox), { signature: signatureHtml(signature) });
      await request("PUT", `${ME}/settings/vacation`, {
        enableAutoReply: vacation.vacationOn,
        responseSubject: vacation.vacationSubject,
        responseBodyPlainText: vacation.vacationText,
      });
    },
  };
};
