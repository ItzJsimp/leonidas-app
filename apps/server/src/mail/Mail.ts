// @effect-diagnostics globalFetch:off globalTimers:off - the Gmail adapters are promise based and take fetch and sleep as injected values.
/**
 * The Mail tab's server side: which mailboxes are connected, the inbox list, thread view, Google
 * sign-in, reply drafts and, for a person only, `send`. Agent tools never reach `send`; a test
 * fails when one does. Google tokens stay in the ServerSecretStore and never reach a client.
 */
import type {
  MailAccountSettingsInput,
  MailAccountSettingsResult,
  MailSaveAccountSettingsInput,
  MailAttachmentInput,
  MailAttachmentResult,
  MailChangeResult,
  MailContactsInput,
  MailContactsResult,
  MailCreateFilterInput,
  MailCreateLabelInput,
  MailOriginalInput,
  MailOriginalResult,
  MailLabelsInput,
  MailLabelsResult,
  MailUserChangeInput,
  MailCreateDraftInput,
  MailCreateDraftResult,
  MailDiscardDraftInput,
  MailDiscardDraftResult,
  MailGoogleConnectResult,
  MailListInput,
  MailListResult,
  MailMailboxesResult,
  MailRemoveMailboxInput,
  MailSendInput,
  MailSendResult,
  MailSetAgentAccessInput,
  MailSettingResult,
  MailThreadInput,
  MailThreadResult,
} from "@t3tools/contracts";
import { assertDraftInput, ProviderError, type MailProvider } from "@t3tools/mail-autopilot";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { ServerSecretStore } from "../auth/ServerSecretStore.ts";
import { ServerConfig } from "../config.ts";
import { makeGmailProvider } from "../mailAutopilot/GmailProvider.ts";
import { makeGmailReader, type GmailReader } from "../mailAutopilot/GmailReader.ts";
import {
  connectGoogle,
  makeTokenSource,
  secretNameFor,
  type GoogleClient,
  type SecretText,
  type TokenSource,
} from "../mailAutopilot/googleOAuth.ts";
import { nodeLoopbackListener, nodeOAuthCrypto } from "../mailAutopilot/googleOAuthNode.ts";
import { ExternalLauncher } from "../process/externalLauncher.ts";
import {
  INBOX_PAGE,
  makeThreadCache,
  readSnapshot,
  removeSnapshot,
  syncInbox,
  writeSnapshot,
  type InboxSnapshot,
} from "./mailIndex.ts";
import { makeMailFilters, type MailFilters } from "./mailFilters.ts";
import { assertOutgoing, type MailSender, makeMailSender } from "./mailSend.ts";
import { sharedGoogleClient } from "./sharedGoogleClient.ts";

const MAILBOXES_SECRET = "mail-mailboxes";
const INDEX_KEY_SECRET = "mail-index-key";
/** Holds "1" once the user let agents read mail. Missing means no. */
const AGENT_ACCESS_SECRET = "mail-agent-access";
/** A thread cached by the last sync is served only while that sync is this fresh. */
const THREAD_FRESH_MS = 60_000;
/** Threads read ahead after a sync, so a click opens them at once. */
const PREFETCH_THREADS = 10;
/** Mail shares the Google client that Calendar saved. */
const GOOGLE_CLIENT_SECRET = "calendar-google-client";

const MailboxesFile = Schema.fromJsonString(
  Schema.Struct({ v: Schema.Number, mailboxes: Schema.Array(Schema.String) }),
);
const ClientFile = Schema.fromJsonString(
  Schema.Struct({ id: Schema.String, secret: Schema.String }),
);
const decodeMailboxes = Schema.decodeUnknownOption(MailboxesFile);
const encodeMailboxes = Schema.encodeSync(MailboxesFile);
const decodeClient = Schema.decodeUnknownOption(ClientFile);

const MESSAGES = {
  googleNotReady:
    "Google sign-in is not available in this build yet. Try again after the next update.",
  unknownMailbox: "That mailbox is not connected.",
  reconnect: "Google sign-in ended for this mailbox. Connect it again.",
  badRecipient: "Use one plain address to reply to.",
  badSubject: "The subject must be one line.",
  draftFailed: "Could not save the draft. Try again in a moment.",
  badLabel: "Give a custom label name.",
  changeFailed: "Could not change this message. Try again in a moment.",
  failed: "Could not read this mailbox. Try again in a moment.",
  signInFailed: "Google sign-in did not finish. Try again.",
  settingFailed: "Could not save that. Try again.",
  sendFailed: "Could not send. Look in Sent before you try again.",
  noRecipient: "Add at least one recipient.",
  badAddresses: "Use plain addresses, separated by commas.",
  badSend: "That message cannot be sent.",
  labelFailed: "Could not make that label. Use a new name with no slash at the start.",
  filterFailed: "Sign in to this mailbox again to allow filters and settings, then try again.",
} as const;

export class Mail extends Context.Service<
  Mail,
  {
    readonly mailboxes: Effect.Effect<MailMailboxesResult>;
    readonly list: (input: MailListInput) => Effect.Effect<MailListResult>;
    readonly thread: (input: MailThreadInput) => Effect.Effect<MailThreadResult>;
    readonly googleConnect: Effect.Effect<MailGoogleConnectResult>;
    /** Saves a reply in Drafts. It never sends. */
    readonly createDraft: (input: MailCreateDraftInput) => Effect.Effect<MailCreateDraftResult>;
    readonly discardDraft: (input: MailDiscardDraftInput) => Effect.Effect<MailDiscardDraftResult>;
    /** Lets agents read and sort mail, or stops them. Only the user calls this. */
    readonly setAgentAccess: (input: MailSetAgentAccessInput) => Effect.Effect<MailSettingResult>;
    /** Forgets one mailbox: its sign-in and its local index. Mail at Google stays. */
    readonly removeMailbox: (input: MailRemoveMailboxInput) => Effect.Effect<MailSettingResult>;
    /** Marks, archives, trashes or labels one message. It never deletes for good and never sends. */
    readonly change: (input: MailUserChangeInput) => Effect.Effect<MailChangeResult>;
    /**
     * Sends one message a person wrote. Only the web client reaches this: no agent tool, autopilot
     * or MCP handler may call it, and a test fails when one does.
     */
    readonly send: (input: MailSendInput) => Effect.Effect<MailSendResult>;
    /** Labels with their counts, for the folder column. */
    readonly labels: (input: MailLabelsInput) => Effect.Effect<MailLabelsResult>;
    readonly createLabel: (input: MailCreateLabelInput) => Effect.Effect<MailSettingResult>;
    /** A Gmail filter on one sender. Block is the `trash` filter. Only the web client calls this. */
    readonly createFilter: (input: MailCreateFilterInput) => Effect.Effect<MailSettingResult>;
    /** One message as Gmail stores it, headers included. */
    readonly original: (input: MailOriginalInput) => Effect.Effect<MailOriginalResult>;
    readonly attachment: (input: MailAttachmentInput) => Effect.Effect<MailAttachmentResult>;
    /** Signature and vacation reply. Only the web client calls these. */
    readonly accountSettings: (
      input: MailAccountSettingsInput,
    ) => Effect.Effect<MailAccountSettingsResult>;
    readonly saveAccountSettings: (
      input: MailSaveAccountSettingsInput,
    ) => Effect.Effect<MailSettingResult>;
    /** Recent people, most frequent first, for recipient suggestions. */
    readonly contacts: (input: MailContactsInput) => Effect.Effect<MailContactsResult>;
  }
>()("t3/mail/Mail") {}

class MailFailure extends Data.TaggedError("MailFailure")<{
  readonly cause: unknown;
  readonly fallback?: string;
}> {}

const plainReason = (err: unknown, fallback: string = MESSAGES.failed): string =>
  err instanceof ProviderError && err.code === "needsReconnect" ? MESSAGES.reconnect : fallback;

/** Best effort: the local sign-in is already gone when this runs. */
const revokeGoogleToken = (token: string): Promise<void> =>
  fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token }).toString(),
  }).then(
    () => undefined,
    () => undefined,
  );

/** Null when the draft is safe to hand to a provider, otherwise the plain-words reason. */
/** Gmail's own labels. The `label` action must not touch them: `TRASH` or `SENT` would fake a move. */
const SYSTEM_LABEL = /^(inbox|sent|draft|trash|spam|unread|starred|important|chat|category_.*)$/i;

/** The label changes for one action, or the plain-words reason it is refused. */
const labelChangeFor = (
  input: MailUserChangeInput,
): { readonly add: readonly string[]; readonly remove: readonly string[] } | string => {
  switch (input.action) {
    case "read":
      return { add: [], remove: ["UNREAD"] };
    case "unread":
      return { add: ["UNREAD"], remove: [] };
    case "archive":
      return { add: [], remove: ["INBOX"] };
    case "trash":
      return { add: ["TRASH"], remove: ["INBOX"] };
    case "star":
      return { add: ["STARRED"], remove: [] };
    case "unstar":
      return { add: [], remove: ["STARRED"] };
    case "spam":
      return { add: ["SPAM"], remove: ["INBOX"] };
    case "inbox":
      return { add: ["INBOX"], remove: ["SPAM", "TRASH"] };
    case "important":
      return { add: ["IMPORTANT"], remove: [] };
    case "unimportant":
      return { add: [], remove: ["IMPORTANT"] };
    case "label":
    case "unlabel": {
      const label = input.label?.trim() ?? "";
      if (label === "" || SYSTEM_LABEL.test(label)) return MESSAGES.badLabel;
      return input.action === "label" ? { add: [label], remove: [] } : { add: [], remove: [label] };
    }
  }
};

/** Null when the message may go out, otherwise the plain-words reason. */
const sendRefusal = (input: MailSendInput): string | null => {
  try {
    assertOutgoing(input);
    return null;
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    if (err.message.startsWith("to needs")) return MESSAGES.noRecipient;
    if (/^(to|cc) must/.test(err.message)) return MESSAGES.badAddresses;
    return err.message.startsWith("subject") ? MESSAGES.badSubject : MESSAGES.badSend;
  }
};

const draftRefusal = (input: MailCreateDraftInput): string | null => {
  try {
    assertDraftInput(input);
    return null;
  } catch (err) {
    if (!(err instanceof ProviderError)) throw err;
    return err.message.startsWith("subject") ? MESSAGES.badSubject : MESSAGES.badRecipient;
  }
};

const make = Effect.gen(function* () {
  const secrets = yield* ServerSecretStore;
  const launcher = yield* ExternalLauncher;
  const envClientId = yield* Config.String("LEONIDAS_GOOGLE_CLIENT_ID").pipe(
    Config.withDefault(""),
  );
  const envClientSecret = yield* Config.String("LEONIDAS_GOOGLE_CLIENT_SECRET").pipe(
    Config.withDefault(""),
  );
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const readSecret = (name: string) =>
    secrets.get(name).pipe(
      Effect.map(Option.match({ onNone: () => null, onSome: (bytes) => decoder.decode(bytes) })),
      Effect.orElseSucceed(() => null),
    );
  const secretText: SecretText = {
    get: (name) => Effect.runPromise(readSecret(name)),
    set: (name, value) => Effect.runPromise(secrets.set(name, encoder.encode(value))),
  };

  const googleClient = Effect.gen(function* () {
    if (envClientId.trim()) {
      return { id: envClientId.trim(), secret: envClientSecret.trim() } satisfies GoogleClient;
    }
    const raw = yield* readSecret(GOOGLE_CLIENT_SECRET);
    const saved = raw === null ? null : Option.getOrNull(decodeClient(raw));
    return saved ?? sharedGoogleClient;
  });

  const loadMailboxes = readSecret(MAILBOXES_SECRET).pipe(
    Effect.map((raw) =>
      raw === null
        ? ([] as ReadonlyArray<string>)
        : Option.match(decodeMailboxes(raw), {
            onNone: () => [] as ReadonlyArray<string>,
            onSome: (file) => file.mailboxes,
          }),
    ),
  );

  const indexDir = `${(yield* ServerConfig).stateDir}/mail`;
  // Without a stored key the index still works, and only lasts until the next start.
  const indexKey = yield* secrets
    .getOrCreateRandom(INDEX_KEY_SECRET, 32)
    .pipe(Effect.orElseSucceed(() => nodeOAuthCrypto.randomBytes(32)));
  interface Local {
    snapshot: InboxSnapshot | null;
    syncedAt: number;
    syncing: Promise<InboxSnapshot> | null;
    readonly threads: ReturnType<typeof makeThreadCache>;
    /** Read once per run. A send clears it, so new recipients show next time. */
    sentTo?: Promise<readonly { readonly name: string; readonly address: string }[]>;
  }
  const locals = new Map<string, Local>();
  const localFor = (address: string): Local => {
    const known = locals.get(address);
    if (known) return known;
    const made = { snapshot: null, syncedAt: 0, syncing: null, threads: makeThreadCache() };
    locals.set(address, made);
    return made;
  };

  // Reads the first threads ahead, one at a time, so user requests keep the quota.
  const prefetch = async (reader: GmailReader, local: Local, snapshot: InboxSnapshot) => {
    for (const { threadId } of snapshot.messages.slice(0, PREFETCH_THREADS)) {
      if (local.threads.get(threadId)) continue;
      local.threads.set(await reader.getThread(threadId));
    }
  };

  const syncMailbox = (address: string, reader: GmailReader): Promise<InboxSnapshot> => {
    const local = localFor(address);
    local.syncing ??= (async () => {
      const prior = local.snapshot ?? (await readSnapshot(indexDir, indexKey, address));
      const { snapshot, changedThreads } = await syncInbox(reader, prior);
      if (changedThreads === null) local.threads.clear();
      else for (const id of changedThreads) local.threads.drop(id);
      // The mailbox may have been removed while Gmail answered.
      if (locals.get(address) !== local) return snapshot;
      local.snapshot = snapshot;
      // @effect-diagnostics-next-line globalDate:off
      local.syncedAt = Date.now();
      if (snapshot.historyId !== prior?.historyId) {
        // A failed write only costs the instant open after a restart.
        await writeSnapshot(indexDir, indexKey, address, snapshot).catch(() => undefined);
      }
      void prefetch(reader, local, snapshot).catch(() => undefined);
      return snapshot;
    })().finally(() => {
      local.syncing = null;
    });
    return local.syncing;
  };

  // One reader and one provider per mailbox, so token refreshes are shared between calls.
  const readers = new Map<
    string,
    {
      reader: GmailReader;
      provider: MailProvider;
      sender: MailSender;
      filters: MailFilters;
      tokens: TokenSource;
    }
  >();
  const toolsFor = (client: GoogleClient, address: string) => {
    const known = readers.get(address);
    if (known) return known;
    const tokens = makeTokenSource({
      client,
      inbox: address,
      secrets: secretText,
      fetch: (url, init) => fetch(url, init),
      // @effect-diagnostics-next-line globalDate:off
      now: () => Date.now(),
    });
    const deps = {
      fetch: (url: string, init: Parameters<typeof fetch>[1]) => fetch(url, init),
      getAccessToken: (opts?: { force?: boolean }) => tokens.getAccessToken(opts),
      sleep: (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
    };
    // 10 parallel reads: a 50-row page took 1.9 s at 3 and about 1.0 s at 10, inside Gmail quota.
    const reader = makeGmailReader({ ...deps, maxInFlight: 10 });
    const provider = makeGmailProvider(deps);
    const made = {
      reader,
      provider,
      sender: makeMailSender(deps),
      filters: makeMailFilters(deps),
      tokens,
    };
    readers.set(address, made);
    return made;
  };

  /** Resolves the tools for a connected mailbox, or the plain-words reason it is not ready. */
  const withMailbox = Effect.fn("Mail.withMailbox")(
    function* <A>(
      address: string,
      run: (tools: {
        reader: GmailReader;
        provider: MailProvider;
        sender: MailSender;
        filters: MailFilters;
      }) => Promise<A>,
      fallback: string = MESSAGES.failed,
    ) {
      const client = yield* googleClient;
      if (!client) return { ok: false, message: MESSAGES.googleNotReady } as const;
      const known = yield* loadMailboxes;
      if (!known.includes(address)) return { ok: false, message: MESSAGES.unknownMailbox } as const;
      const value = yield* Effect.tryPromise({
        try: () => run(toolsFor(client, address)),
        catch: (cause) => new MailFailure({ cause, fallback }),
      });
      return { ok: true, value } as const;
    },
    Effect.catch((cause: MailFailure) =>
      Effect.succeed({ ok: false, message: plainReason(cause.cause, cause.fallback) } as const),
    ),
  );

  const mailboxes: Mail["Service"]["mailboxes"] = Effect.gen(function* () {
    const list = yield* loadMailboxes;
    const agentAccess = (yield* readSecret(AGENT_ACCESS_SECRET)) === "1";
    return { mailboxes: list.map((address) => ({ address })), agentAccess };
  });

  const settled = Effect.match({
    onSuccess: () => ({ ok: true, message: "" }),
    onFailure: () => ({ ok: false, message: MESSAGES.settingFailed }),
  });

  const setAgentAccess: Mail["Service"]["setAgentAccess"] = ({ allowed }) =>
    secrets.set(AGENT_ACCESS_SECRET, encoder.encode(allowed ? "1" : "0")).pipe(settled);

  const removeMailbox: Mail["Service"]["removeMailbox"] = Effect.fn("Mail.removeMailbox")(
    function* ({ mailbox }: MailRemoveMailboxInput) {
      const known = yield* loadMailboxes;
      if (!known.includes(mailbox)) return { ok: false, message: MESSAGES.unknownMailbox };
      const token = yield* readSecret(secretNameFor(mailbox));
      // A client the user saved is shared with Calendar, and a revoke would sign that out too.
      const ownClient = envClientId.trim() || (yield* readSecret(GOOGLE_CLIENT_SECRET));
      readers.delete(mailbox);
      locals.delete(mailbox);
      return yield* Effect.gen(function* () {
        yield* secrets.set(
          MAILBOXES_SECRET,
          encoder.encode(
            encodeMailboxes({ v: 1, mailboxes: known.filter((box) => box !== mailbox) }),
          ),
        );
        yield* secrets.remove(secretNameFor(mailbox));
        yield* Effect.promise(() => removeSnapshot(indexDir, mailbox));
        const refresh = token && /"refreshToken":"([^"]+)"/.exec(token)?.[1];
        if (refresh && !ownClient) yield* Effect.promise(() => revokeGoogleToken(refresh));
      }).pipe(settled);
    },
    Effect.orElseSucceed(() => ({ ok: false, message: MESSAGES.settingFailed })),
  );

  /** The plain inbox is the only view the local index holds. */
  const isInbox = (input: MailListInput) =>
    !input.query &&
    input.labelId === undefined &&
    input.pageToken === undefined &&
    input.limit === INBOX_PAGE;

  const list: Mail["Service"]["list"] = (input) => {
    if (input.cached) {
      return Effect.gen(function* () {
        const known = yield* loadMailboxes;
        const snapshot =
          isInbox(input) && known.includes(input.mailbox)
            ? (localFor(input.mailbox).snapshot ??
              (yield* Effect.promise(() => readSnapshot(indexDir, indexKey, input.mailbox))))
            : null;
        return {
          ok: true,
          message: "",
          messages: snapshot?.messages ?? [],
          nextPageToken: snapshot?.nextPageToken ?? null,
        };
      });
    }
    return withMailbox(input.mailbox, async ({ reader }) => {
      if (isInbox(input)) return syncMailbox(input.mailbox, reader);
      return reader.listMessages({
        ...(input.query === undefined ? {} : { query: input.query }),
        ...(input.labelId === undefined ? {} : { labelId: input.labelId }),
        ...(input.pageToken === undefined ? {} : { pageToken: input.pageToken }),
        ...(input.limit === undefined ? {} : { limit: input.limit }),
      });
    }).pipe(
      Effect.map((got) =>
        got.ok
          ? {
              ok: true,
              message: "",
              messages: got.value.messages,
              nextPageToken: got.value.nextPageToken,
            }
          : { ok: false, message: got.message, messages: [], nextPageToken: null },
      ),
    );
  };

  const thread: Mail["Service"]["thread"] = (input) =>
    withMailbox(input.mailbox, async ({ reader }) => {
      const local = localFor(input.mailbox);
      // @effect-diagnostics-next-line globalDate:off
      const fresh = Date.now() - local.syncedAt < THREAD_FRESH_MS;
      const cached = fresh ? local.threads.get(input.threadId) : undefined;
      if (cached) return cached;
      const read = await reader.getThread(input.threadId);
      local.threads.set(read);
      return read;
    }).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "", thread: got.value } : { ok: false, message: got.message },
      ),
    );

  const createDraft: Mail["Service"]["createDraft"] = (input) => {
    // Header safety first: a bad recipient or subject never reaches the network.
    const refusal = draftRefusal(input);
    if (refusal !== null) return Effect.succeed({ ok: false, message: refusal });
    return withMailbox(
      input.mailbox,
      ({ provider }) => {
        localFor(input.mailbox).threads.clear();
        return provider.createDraft({
          threadId: input.threadId,
          to: input.to,
          subject: input.subject,
          body: input.body,
        });
      },
      MESSAGES.draftFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "Draft saved.", draftId: got.value.id }
          : { ok: false, message: got.message },
      ),
    );
  };

  const discardDraft: Mail["Service"]["discardDraft"] = (input) =>
    withMailbox(input.mailbox, ({ provider }) => {
      localFor(input.mailbox).threads.clear();
      return provider.deleteDraft(input.draftId);
    }).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "Draft discarded." } : { ok: false, message: got.message },
      ),
    );

  const change: Mail["Service"]["change"] = (input) => {
    const labels = labelChangeFor(input);
    if (typeof labels === "string") return Effect.succeed({ ok: false, message: labels });
    return withMailbox(
      input.mailbox,
      ({ provider }) => {
        localFor(input.mailbox).threads.clear();
        return provider.modifyLabels(input.messageId, labels);
      },
      MESSAGES.changeFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "Done." } : { ok: false, message: got.message },
      ),
    );
  };

  const send: Mail["Service"]["send"] = (input) => {
    // Header safety first: a bad address or subject never reaches the network.
    const refusal = sendRefusal(input);
    if (refusal !== null) return Effect.succeed({ ok: false, message: refusal });
    return withMailbox(
      input.mailbox,
      ({ sender }) => {
        const local = localFor(input.mailbox);
        local.threads.clear();
        delete local.sentTo;
        return sender.deliver(input);
      },
      MESSAGES.sendFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "Message sent." } : { ok: false, message: got.message },
      ),
    );
  };

  const labels: Mail["Service"]["labels"] = (input) =>
    withMailbox(input.mailbox, ({ reader }) => reader.listLabels()).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "", labels: got.value }
          : { ok: false, message: got.message, labels: [] },
      ),
    );

  const createLabel: Mail["Service"]["createLabel"] = (input) =>
    withMailbox(
      input.mailbox,
      ({ provider }) => provider.ensureLabel(input.name),
      MESSAGES.labelFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "Label made." } : { ok: false, message: got.message },
      ),
    );

  const createFilter: Mail["Service"]["createFilter"] = (input) =>
    withMailbox(
      input.mailbox,
      ({ filters }) =>
        // A mailbox signed in before filters existed lacks the scope: Gmail answers 403.
        filters.create(input.from, input.action).catch((err: unknown) => {
          throw err instanceof ProviderError && err.code === "needsReconnect"
            ? new Error("filter scope")
            : err;
        }),
      MESSAGES.filterFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "Filter made." } : { ok: false, message: got.message },
      ),
    );

  const original: Mail["Service"]["original"] = (input) =>
    withMailbox(input.mailbox, ({ reader }) => reader.rawMessage(input.messageId)).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "", raw: got.value }
          : { ok: false, message: got.message, raw: "" },
      ),
    );

  const attachment: Mail["Service"]["attachment"] = (input) =>
    withMailbox(input.mailbox, ({ reader }) =>
      reader.attachment(input.messageId, input.index),
    ).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "", ...got.value }
          : { ok: false, message: got.message, name: "", mimeType: "", data: "" },
      ),
    );

  // A mailbox signed in before settings access answers 403: ask for a new sign-in.
  const needsSettingsScope = (err: unknown) => {
    throw err instanceof ProviderError && err.code === "needsReconnect"
      ? new Error("settings scope")
      : err;
  };

  const accountSettings: Mail["Service"]["accountSettings"] = (input) =>
    withMailbox(
      input.mailbox,
      ({ filters }) => filters.read(input.mailbox).catch(needsSettingsScope),
      MESSAGES.filterFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "", settings: got.value }
          : { ok: false, message: got.message },
      ),
    );

  const saveAccountSettings: Mail["Service"]["saveAccountSettings"] = ({
    mailbox,
    signature,
    ...vacation
  }) =>
    withMailbox(
      mailbox,
      ({ filters }) => filters.save(mailbox, signature, vacation).catch(needsSettingsScope),
      MESSAGES.filterFailed,
    ).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "Saved." } : { ok: false, message: got.message },
      ),
    );

  const contacts: Mail["Service"]["contacts"] = (input) =>
    withMailbox(input.mailbox, async ({ reader }) => {
      const local = localFor(input.mailbox);
      local.sentTo ??= reader.sentRecipients().catch((err: unknown) => {
        delete local.sentTo;
        throw err;
      });
      const people = [
        ...(await local.sentTo),
        ...(local.snapshot?.messages ?? []).map((m) => ({
          name: m.fromName,
          address: m.fromAddress,
        })),
      ];
      const own = input.mailbox.toLowerCase();
      const seen = new Map<string, { name: string; address: string; count: number }>();
      for (const p of people) {
        if (p.address === "" || p.address === own || !p.address.includes("@")) continue;
        const known = seen.get(p.address);
        if (known) {
          known.count += 1;
          known.name ||= p.name;
        } else seen.set(p.address, { ...p, count: 1 });
      }
      return [...seen.values()]
        .toSorted((a, b) => b.count - a.count)
        .slice(0, 300)
        .map(({ name, address }) => ({ name, address }));
    }).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "", contacts: got.value }
          : { ok: false, message: got.message, contacts: [] },
      ),
    );

  const googleConnect: Mail["Service"]["googleConnect"] = Effect.gen(function* () {
    const client = yield* googleClient;
    if (!client) return { ok: false, message: MESSAGES.googleNotReady } as const;
    const signedIn = yield* Effect.tryPromise({
      try: () =>
        connectGoogle({
          client,
          fetch: (url, init) => fetch(url, init),
          secrets: secretText,
          listener: nodeLoopbackListener,
          crypto: nodeOAuthCrypto,
          openUrl: (url) => Effect.runPromise(launcher.launchBrowser(url)),
          // @effect-diagnostics-next-line globalDate:off
          now: () => Date.now(),
        }),
      catch: (cause) => new MailFailure({ cause }),
    });
    const known = yield* loadMailboxes;
    if (!known.includes(signedIn.inbox)) {
      yield* secrets.set(
        MAILBOXES_SECRET,
        encoder.encode(encodeMailboxes({ v: 1, mailboxes: [...known, signedIn.inbox] })),
      );
    }
    readers.get(signedIn.inbox)?.tokens.reset();
    return { ok: true, message: "Signed in.", mailbox: signedIn.inbox } as const;
  }).pipe(
    // A page reload must not drop the mailbox after Google already saved its token.
    Effect.uninterruptible,
    Effect.orElseSucceed(() => ({ ok: false, message: MESSAGES.signInFailed })),
  );

  return Mail.of({
    mailboxes,
    list,
    thread,
    googleConnect,
    createDraft,
    discardDraft,
    change,
    labels,
    createLabel,
    createFilter,
    original,
    attachment,
    contacts,
    accountSettings,
    saveAccountSettings,
    send,
    setAgentAccess,
    removeMailbox,
  });
});

export const layer = Layer.effect(Mail, make);
