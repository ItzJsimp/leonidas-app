import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import type {
  MailChangeResult,
  MailAttachmentResult,
  MailFilterAction,
  MailOriginalResult,
  MailGoogleConnectResult,
  MailSendResult,
  MailSettingResult,
  MailUserChangeAction,
} from "@t3tools/contracts";

import type { ComposeFields } from "./mail.logic";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

const OFFLINE = "Could not reach the app. Try again.";

/** The connected mailboxes. Re-read with `refresh` after a sign-in. */
export function useMailboxes() {
  const environmentId = usePrimaryEnvironmentId();
  return useEnvironmentQuery(
    environmentId === null ? null : serverEnvironment.mailMailboxes({ environmentId, input: {} }),
  );
}

/**
 * One page of a mailbox. `query` is Gmail search text. An empty query shows the inbox. `cached`
 * answers from the server's local copy, with no call to Gmail.
 */
export function useMailList(
  mailbox: string | null,
  query: string,
  page: {
    readonly pageToken?: string | undefined;
    readonly cached?: boolean;
    readonly labelId?: string | null | undefined;
  } = {},
) {
  const environmentId = usePrimaryEnvironmentId();
  const text = query.trim();
  return useEnvironmentQuery(
    environmentId === null || mailbox === null
      ? null
      : serverEnvironment.mailList({
          environmentId,
          input: {
            mailbox,
            limit: 50,
            ...(text === "" ? {} : { query: text }),
            ...(page.labelId ? { labelId: page.labelId } : {}),
            ...(page.pageToken === undefined ? {} : { pageToken: page.pageToken }),
            ...(page.cached ? { cached: true } : {}),
          },
        }),
  );
}

/**
 * One page of the open view: a folder, or a search when `query` has text. The first inbox page
 * shows the local copy while Gmail's answer is on its way.
 */
export function useMailPage(
  mailbox: string | null,
  query: string,
  labelId: string | null,
  pageToken: string | undefined,
) {
  const searching = query.trim() !== "";
  const fresh = useMailList(mailbox, query, {
    pageToken,
    labelId: searching ? null : labelId,
  });
  const first = pageToken === undefined && !searching && labelId === null;
  const local = useMailList(first ? mailbox : null, "", { cached: true });
  const data = fresh.data ?? (first && local.data?.messages.length ? local.data : undefined);
  return {
    data,
    error: fresh.error,
    refresh: fresh.refresh,
    updatedAt: fresh.dataUpdatedAt,
  };
}

export function useMailThread(mailbox: string | null, threadId: string | null) {
  const environmentId = usePrimaryEnvironmentId();
  return useEnvironmentQuery(
    environmentId === null || mailbox === null || threadId === null
      ? null
      : serverEnvironment.mailThread({ environmentId, input: { mailbox, threadId } }),
  );
}

function settle<A, E>(result: AtomCommandResult<A, E>, fallback: A): A {
  return result._tag === "Success" ? result.value : fallback;
}

/** Opens Google sign-in. A failed call becomes a plain `ok: false` answer, so the screen shows words. */
export function useMailConnect() {
  const environmentId = usePrimaryEnvironmentId();
  const connect = useAtomCommand(serverEnvironment.mailGoogleConnect, { reportFailure: false });
  const failed: MailGoogleConnectResult = { ok: false, message: OFFLINE };
  return async (): Promise<MailGoogleConnectResult> =>
    environmentId === null ? failed : settle(await connect({ environmentId, input: {} }), failed);
}

/** Sends one message a person wrote. A failed call becomes a plain `ok: false` answer. */
export function useMailSend() {
  const environmentId = usePrimaryEnvironmentId();
  const send = useAtomCommand(serverEnvironment.mailSend, { reportFailure: false });
  const failed: MailSendResult = { ok: false, message: OFFLINE };
  return async (mailbox: string, fields: ComposeFields): Promise<MailSendResult> => {
    if (environmentId === null) return failed;
    return settle(
      await send({
        environmentId,
        input: {
          mailbox,
          to: fields.to,
          subject: fields.subject,
          body: fields.body,
          ...(fields.cc.trim() === "" ? {} : { cc: fields.cc }),
          ...(fields.threadId === undefined ? {} : { threadId: fields.threadId }),
          ...(fields.inReplyTo === undefined ? {} : { inReplyTo: fields.inReplyTo }),
          ...(fields.references === undefined ? {} : { references: fields.references }),
          ...(fields.reaction === undefined ? {} : { reaction: fields.reaction }),
        },
      }),
      failed,
    );
  };
}

/** The two mailbox settings: whether agents may read mail, and forgetting a mailbox. */
export function useMailSettings() {
  const environmentId = usePrimaryEnvironmentId();
  const access = useAtomCommand(serverEnvironment.mailSetAgentAccess, { reportFailure: false });
  const remove = useAtomCommand(serverEnvironment.mailRemoveMailbox, { reportFailure: false });
  const failed: MailSettingResult = { ok: false, message: OFFLINE };
  return {
    setAgentAccess: async (allowed: boolean): Promise<MailSettingResult> =>
      environmentId === null
        ? failed
        : settle(await access({ environmentId, input: { allowed } }), failed),
    removeMailbox: async (mailbox: string): Promise<MailSettingResult> =>
      environmentId === null
        ? failed
        : settle(await remove({ environmentId, input: { mailbox } }), failed),
  };
}

/** Labels with counts for the folder column. */
export function useMailLabels(mailbox: string | null) {
  const environmentId = usePrimaryEnvironmentId();
  return useEnvironmentQuery(
    environmentId === null || mailbox === null
      ? null
      : serverEnvironment.mailLabels({ environmentId, input: { mailbox } }),
  );
}

/** Applies one action to several messages. The first failure comes back as the answer. */
export function useMailChange() {
  const environmentId = usePrimaryEnvironmentId();
  const change = useAtomCommand(serverEnvironment.mailChange, { reportFailure: false });
  const failed: MailChangeResult = { ok: false, message: OFFLINE };
  return async (
    mailbox: string,
    messageIds: ReadonlyArray<string>,
    action: MailUserChangeAction,
    label?: string,
  ): Promise<MailChangeResult> => {
    if (environmentId === null) return failed;
    const results = await Promise.all(
      messageIds.map(async (messageId) =>
        settle(
          await change({
            environmentId,
            input: { mailbox, messageId, action, ...(label === undefined ? {} : { label }) },
          }),
          failed,
        ),
      ),
    );
    return results.find((r) => !r.ok) ?? { ok: true, message: "Done." };
  };
}

/** Label, filter and raw-message calls for the folder column and the open mail. */
export function useMailTools() {
  const environmentId = usePrimaryEnvironmentId();
  const label = useAtomCommand(serverEnvironment.mailCreateLabel, { reportFailure: false });
  const filter = useAtomCommand(serverEnvironment.mailCreateFilter, { reportFailure: false });
  const raw = useAtomCommand(serverEnvironment.mailOriginal, { reportFailure: false });
  const failed: MailSettingResult = { ok: false, message: OFFLINE };
  const noRaw: MailOriginalResult = { ...failed, raw: "" };
  return {
    createLabel: async (mailbox: string, name: string): Promise<MailSettingResult> =>
      environmentId === null
        ? failed
        : settle(await label({ environmentId, input: { mailbox, name } }), failed),
    createFilter: async (
      mailbox: string,
      from: string,
      action: MailFilterAction,
    ): Promise<MailSettingResult> =>
      environmentId === null
        ? failed
        : settle(await filter({ environmentId, input: { mailbox, from, action } }), failed),
    original: async (mailbox: string, messageId: string): Promise<MailOriginalResult> =>
      environmentId === null
        ? noRaw
        : settle(await raw({ environmentId, input: { mailbox, messageId } }), noRaw),
  };
}

/** Recent people for recipient suggestions. Read once, then kept for 5 minutes. */
export function useMailContacts(mailbox: string | null) {
  const environmentId = usePrimaryEnvironmentId();
  const query = useEnvironmentQuery(
    environmentId === null || mailbox === null
      ? null
      : serverEnvironment.mailContacts({ environmentId, input: { mailbox } }),
  );
  return query.data?.ok ? query.data.contacts : [];
}

/** One attachment's bytes, read when the person opens it. */
export function useMailAttachment() {
  const environmentId = usePrimaryEnvironmentId();
  const read = useAtomCommand(serverEnvironment.mailAttachment, { reportFailure: false });
  const failed: MailAttachmentResult = {
    ok: false,
    message: OFFLINE,
    name: "",
    mimeType: "",
    data: "",
  };
  return async (mailbox: string, messageId: string, index: number) =>
    environmentId === null
      ? failed
      : settle(await read({ environmentId, input: { mailbox, messageId, index } }), failed);
}

/** The signature and vacation reply, read from Gmail and kept for 5 minutes. */
export function useMailAccountSettings(mailbox: string | null) {
  const environmentId = usePrimaryEnvironmentId();
  const query = useEnvironmentQuery(
    environmentId === null || mailbox === null
      ? null
      : serverEnvironment.mailAccountSettings({ environmentId, input: { mailbox } }),
  );
  const save = useAtomCommand(serverEnvironment.mailSaveAccountSettings, { reportFailure: false });
  const failed: MailSettingResult = { ok: false, message: OFFLINE };
  return {
    data: query.data,
    refresh: query.refresh,
    save: async (input: {
      readonly signature: string;
      readonly vacationOn: boolean;
      readonly vacationSubject: string;
      readonly vacationText: string;
    }): Promise<MailSettingResult> =>
      environmentId === null || mailbox === null
        ? failed
        : settle(await save({ environmentId, input: { mailbox, ...input } }), failed),
  };
}
