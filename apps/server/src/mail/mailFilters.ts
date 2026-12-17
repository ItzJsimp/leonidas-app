// @effect-diagnostics globalFetch:off globalTimers:off - the Gmail adapters are promise based and take fetch and sleep as injected values.
/**
 * Gmail filters for Block and Filter messages like this. Only the web client reaches this, through
 * `Mail.createFilter`. Agents have no path here. This module owns a single Gmail route.
 */
import type { MailFilterAction } from "@t3tools/contracts";
import { ProviderError } from "@t3tools/mail-autopilot";

import { type GmailRequestDeps, makeGmailRequest } from "../mailAutopilot/gmailRequest.ts";

export const FILTER_ROUTE = /^POST \/gmail\/v1\/users\/me\/settings\/filters$/;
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

export interface MailFilters {
  create(from: string, action: MailFilterAction): Promise<void>;
}

export const makeMailFilters = (deps: GmailRequestDeps): MailFilters => {
  const request = makeGmailRequest(deps, [FILTER_ROUTE]);
  return {
    async create(from, action) {
      if (!SENDER.test(from)) throw new ProviderError("invalid", "from must be one address");
      await request("POST", PATH, { criteria: { from }, action: filterActionFor(action) });
    },
  };
};
