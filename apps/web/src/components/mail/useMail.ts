import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import type {
  MailCreateDraftResult,
  MailDiscardDraftResult,
  MailChangeResult,
  MailGoogleConnectResult,
  MailSettingResult,
  MailUserChangeAction,
} from "@t3tools/contracts";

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
  return { data, error: fresh.error, refresh: fresh.refresh };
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

export interface MailDraftFields {
  readonly mailbox: string;
  readonly threadId: string;
  readonly to: string;
  readonly subject: string;
  readonly body: string;
}

/** Saves a reply in the mailbox's Drafts folder. Nothing is sent. */
export function useMailCreateDraft() {
  const environmentId = usePrimaryEnvironmentId();
  const create = useAtomCommand(serverEnvironment.mailCreateDraft, { reportFailure: false });
  const failed: MailCreateDraftResult = { ok: false, message: OFFLINE };
  return async (fields: MailDraftFields): Promise<MailCreateDraftResult> =>
    environmentId === null
      ? failed
      : settle(await create({ environmentId, input: fields }), failed);
}

export function useMailDiscardDraft() {
  const environmentId = usePrimaryEnvironmentId();
  const discard = useAtomCommand(serverEnvironment.mailDiscardDraft, { reportFailure: false });
  const failed: MailDiscardDraftResult = { ok: false, message: OFFLINE };
  return async (mailbox: string, draftId: string): Promise<MailDiscardDraftResult> =>
    environmentId === null
      ? failed
      : settle(await discard({ environmentId, input: { mailbox, draftId } }), failed);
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
  ): Promise<MailChangeResult> => {
    if (environmentId === null) return failed;
    const results = await Promise.all(
      messageIds.map(async (messageId) =>
        settle(await change({ environmentId, input: { mailbox, messageId, action } }), failed),
      ),
    );
    return results.find((r) => !r.ok) ?? { ok: true, message: "Done." };
  };
}
