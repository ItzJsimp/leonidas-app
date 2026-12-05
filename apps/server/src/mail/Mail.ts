// @effect-diagnostics globalFetch:off globalTimers:off - the Gmail adapters are promise based and take fetch and sleep as injected values.
/**
 * The Mail tab's server side: which mailboxes are connected, the inbox list, thread view and
 * Google sign-in. Read only. Google tokens stay in the ServerSecretStore and never reach a client.
 */
import type {
  MailGoogleConnectResult,
  MailListInput,
  MailListResult,
  MailMailboxesResult,
  MailThreadInput,
  MailThreadResult,
} from "@t3tools/contracts";
import { ProviderError, type MailReader } from "@t3tools/mail-autopilot";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { ServerSecretStore } from "../auth/ServerSecretStore.ts";
import { makeGmailReader } from "../mailAutopilot/GmailReader.ts";
import {
  connectGoogle,
  makeTokenSource,
  type GoogleClient,
  type SecretText,
  type TokenSource,
} from "../mailAutopilot/googleOAuth.ts";
import { nodeLoopbackListener, nodeOAuthCrypto } from "../mailAutopilot/googleOAuthNode.ts";
import { ExternalLauncher } from "../process/externalLauncher.ts";

const MAILBOXES_SECRET = "mail-mailboxes";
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
  googleNotReady: "Google sign-in is not set up yet. Save a Google client ID in Calendar first.",
  unknownMailbox: "That mailbox is not connected.",
  reconnect: "Google sign-in ended for this mailbox. Connect it again.",
  failed: "Could not read this mailbox. Try again in a moment.",
  signInFailed: "Google sign-in did not finish. Try again.",
} as const;

export class Mail extends Context.Service<
  Mail,
  {
    readonly mailboxes: Effect.Effect<MailMailboxesResult>;
    readonly list: (input: MailListInput) => Effect.Effect<MailListResult>;
    readonly thread: (input: MailThreadInput) => Effect.Effect<MailThreadResult>;
    readonly googleConnect: Effect.Effect<MailGoogleConnectResult>;
  }
>()("t3/mail/Mail") {}

class MailFailure extends Data.TaggedError("MailFailure")<{ readonly cause: unknown }> {}

const plainReason = (err: unknown): string =>
  err instanceof ProviderError && err.code === "needsReconnect"
    ? MESSAGES.reconnect
    : MESSAGES.failed;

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
    return raw === null ? null : Option.getOrNull(decodeClient(raw));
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

  // One reader per mailbox, so token refreshes are shared between calls.
  const readers = new Map<string, { reader: MailReader; tokens: TokenSource }>();
  const readerFor = (client: GoogleClient, address: string) => {
    const known = readers.get(address);
    if (known) return known.reader;
    const tokens = makeTokenSource({
      client,
      inbox: address,
      secrets: secretText,
      fetch: (url, init) => fetch(url, init),
      // @effect-diagnostics-next-line globalDate:off
      now: () => Date.now(),
    });
    const reader = makeGmailReader({
      fetch: (url, init) => fetch(url, init),
      getAccessToken: (opts) => tokens.getAccessToken(opts),
      // 10 parallel reads: a 50-row page took 1.9 s at 3 and about 1.0 s at 10, inside Gmail quota.
      maxInFlight: 10,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
    readers.set(address, { reader, tokens });
    return reader;
  };

  /** Resolves the reader for a connected mailbox, or the plain-words reason it is not ready. */
  const withReader = Effect.fn("Mail.withReader")(
    function* <A>(address: string, run: (reader: MailReader) => Promise<A>) {
      const client = yield* googleClient;
      if (!client) return { ok: false, message: MESSAGES.googleNotReady } as const;
      const known = yield* loadMailboxes;
      if (!known.includes(address)) return { ok: false, message: MESSAGES.unknownMailbox } as const;
      const value = yield* Effect.tryPromise({
        try: () => run(readerFor(client, address)),
        catch: (cause) => new MailFailure({ cause }),
      });
      return { ok: true, value } as const;
    },
    Effect.catch((cause: MailFailure) =>
      Effect.succeed({ ok: false, message: plainReason(cause.cause) } as const),
    ),
  );

  const mailboxes: Mail["Service"]["mailboxes"] = loadMailboxes.pipe(
    Effect.map((list) => ({ mailboxes: list.map((address) => ({ address })) })),
  );

  const list: Mail["Service"]["list"] = (input) =>
    withReader(input.mailbox, (reader) =>
      reader.listMessages({
        ...(input.query === undefined ? {} : { query: input.query }),
        ...(input.labelId === undefined ? {} : { labelId: input.labelId }),
        ...(input.pageToken === undefined ? {} : { pageToken: input.pageToken }),
        ...(input.limit === undefined ? {} : { limit: input.limit }),
      }),
    ).pipe(
      Effect.map((got) =>
        got.ok
          ? { ok: true, message: "", ...got.value }
          : { ok: false, message: got.message, messages: [], nextPageToken: null },
      ),
    );

  const thread: Mail["Service"]["thread"] = (input) =>
    withReader(input.mailbox, (reader) => reader.getThread(input.threadId)).pipe(
      Effect.map((got) =>
        got.ok ? { ok: true, message: "", thread: got.value } : { ok: false, message: got.message },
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

  return Mail.of({ mailboxes, list, thread, googleConnect });
});

export const layer = Layer.effect(Mail, make);
