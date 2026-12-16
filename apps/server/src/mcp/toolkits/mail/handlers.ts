import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as Mail from "#server/mail/Mail.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { MailToolkit } from "./tools.ts";

const failure = (message: string) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message });

/** The named mailbox, or the only connected one. Several or none gives the agent a plain reason. */
const resolveMailbox = Effect.fn("MailToolkit.resolveMailbox")(function* (
  requested: string | undefined,
) {
  const mail = yield* Mail.Mail;
  const { mailboxes, agentAccess } = yield* mail.mailboxes;
  if (!agentAccess) {
    return yield* failure(
      "Agents may not read mail. Only the user can allow it, with Agent access in the Mail tab.",
    );
  }
  const named = requested?.trim();
  if (named) return named;
  const [only, ...rest] = mailboxes;
  if (only === undefined) {
    return yield* failure("No mailbox is connected. Ask the user to add one in the Mail tab.");
  }
  if (rest.length > 0) {
    const names = mailboxes.map((box) => box.address).join(", ");
    return yield* failure(`Several mailboxes are connected: ${names}. Pass \`mailbox\`.`);
  }
  return only.address;
});

export const layer = McpToolAccess.toLayer(MailToolkit, {
  leo_mail_list: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const mail = yield* Mail.Mail;
      const mailbox = yield* resolveMailbox(input.mailbox);
      const query = input.query?.trim();
      const listed = yield* mail.list({
        mailbox,
        ...(query ? { query } : {}),
        ...(input.limit === undefined ? {} : { limit: input.limit }),
      });
      return { ...listed, mailbox };
    }),
  ),
  leo_mail_thread: McpToolAccess.reads((input) =>
    Effect.gen(function* () {
      const mail = yield* Mail.Mail;
      const mailbox = yield* resolveMailbox(input.mailbox);
      const result = yield* mail.thread({ mailbox, threadId: input.threadId });
      if (!result.thread) return result;
      // Agents read the text. The sender's HTML would only fill their context.
      const messages = result.thread.messages.map(({ bodyHtml: _html, ...message }) => message);
      return { ...result, thread: { ...result.thread, messages } };
    }),
  ),
  leo_mail_change: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const mail = yield* Mail.Mail;
      const mailbox = yield* resolveMailbox(input.mailbox);
      return yield* mail.change({
        mailbox,
        messageId: input.messageId,
        action: input.action,
        ...(input.label === undefined ? {} : { label: input.label }),
      });
    }),
  ),
  leo_mail_draft: McpToolAccess.writes((input) =>
    Effect.gen(function* () {
      const mail = yield* Mail.Mail;
      const mailbox = yield* resolveMailbox(input.mailbox);
      return yield* mail.createDraft({
        mailbox,
        threadId: input.threadId,
        to: input.to,
        subject: input.subject,
        body: input.body,
      });
    }),
  ),
});
