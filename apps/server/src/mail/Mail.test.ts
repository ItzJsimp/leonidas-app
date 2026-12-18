import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { ServerSecretStore } from "../auth/ServerSecretStore.ts";
import { ServerConfig } from "../config.ts";
import { ExternalLauncher } from "../process/externalLauncher.ts";
import { layer, Mail } from "./Mail.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const makeLayer = (store: Map<string, string>) =>
  layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(ServerSecretStore)({
          getOrCreateRandom: (_name, bytes) => Effect.succeed(new Uint8Array(bytes)),
          get: (name) =>
            Effect.sync(() =>
              store.has(name) ? Option.some(encoder.encode(store.get(name)!)) : Option.none(),
            ),
          remove: (name) =>
            Effect.sync(() => {
              store.delete(name);
            }),
          set: (name, value) =>
            Effect.sync(() => {
              store.set(name, decoder.decode(value));
            }),
        }),
        Layer.mock(ExternalLauncher)({}),
        ServerConfig.layerTest(process.cwd(), { prefix: "mail-test-" }),
      ),
    ),
    Layer.provide(NodeServices.layer),
  );

const withMail = <A>(
  store: Map<string, string>,
  use: (mail: Mail["Service"]) => Effect.Effect<A>,
) =>
  Effect.gen(function* () {
    return yield* use(yield* Mail);
  }).pipe(Effect.provide(makeLayer(store)));

const client = JSON.stringify({ id: "x.apps.googleusercontent.com", secret: "s" });
const boxes = JSON.stringify({ v: 1, mailboxes: ["jake@example.test"] });

describe("Mail service", () => {
  it.effect("keeps agents out of mail until the user allows them", () =>
    withMail(new Map(), (mail) =>
      Effect.gen(function* () {
        const before = (yield* mail.mailboxes).agentAccess;
        yield* mail.setAgentAccess({ allowed: true });
        return [before, (yield* mail.mailboxes).agentAccess];
      }),
    ).pipe(Effect.map((got) => expect(got).toEqual([false, true]))),
  );

  it.effect("forgets a removed mailbox and its sign-in", () => {
    const store = new Map([
      ["mail-mailboxes", boxes],
      ["calendar-google-client", client],
      ["mail-autopilot-google-jake@example.test", '{"v":1,"refreshToken":"r","scope":"s"}'],
    ]);
    return withMail(store, (mail) =>
      Effect.gen(function* () {
        const got = yield* mail.removeMailbox({ mailbox: "jake@example.test" });
        return { got, left: (yield* mail.mailboxes).mailboxes };
      }),
    ).pipe(
      Effect.map(({ got, left }) => {
        expect(got.ok).toBe(true);
        expect(left).toEqual([]);
        expect(store.has("mail-autopilot-google-jake@example.test")).toBe(false);
      }),
    );
  });

  it.effect("lists the saved mailboxes", () =>
    withMail(new Map([["mail-mailboxes", boxes]]), (mail) => mail.mailboxes).pipe(
      Effect.map((got) => expect(got.mailboxes).toEqual([{ address: "jake@example.test" }])),
    ),
  );

  it.effect("says Google is not set up when no client is saved", () =>
    withMail(new Map([["mail-mailboxes", boxes]]), (mail) =>
      mail.list({ mailbox: "jake@example.test" }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toContain("Google sign-in is not available");
        expect(got.messages).toEqual([]);
      }),
    ),
  );

  it.effect("refuses a mailbox that was never connected", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) => mail.thread({ mailbox: "other@example.test", threadId: "t1" }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toBe("That mailbox is not connected.");
      }),
    ),
  );
  it.effect("refuses a draft for a mailbox that was never connected", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) =>
        mail.createDraft({
          mailbox: "other@example.test",
          threadId: "t1",
          to: "sam@example.test",
          subject: "Re: Hi",
          body: "Thanks.",
        }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toBe("That mailbox is not connected.");
        expect(got.draftId).toBeUndefined();
      }),
    ),
  );

  it.effect("refuses a draft with more than one recipient before any network call", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) =>
        mail.createDraft({
          mailbox: "jake@example.test",
          threadId: "t1",
          to: "sam@example.test, kim@example.test",
          subject: "Re: Hi",
          body: "Thanks.",
        }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toBe("Use one plain address to reply to.");
      }),
    ),
  );

  it.effect("refuses a subject with a line break", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) =>
        mail.createDraft({
          mailbox: "jake@example.test",
          threadId: "t1",
          to: "sam@example.test",
          subject: "Re: Hi\r\nBcc: x@example.test",
          body: "Thanks.",
        }),
    ).pipe(Effect.map((got) => expect(got.ok).toBe(false))),
  );

  it.effect("refuses to discard a draft in a mailbox that was never connected", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) => mail.discardDraft({ mailbox: "other@example.test", draftId: "d1" }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toBe("That mailbox is not connected.");
      }),
    ),
  );

  it.effect("refuses a change in a mailbox that was never connected", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) => mail.change({ mailbox: "other@example.test", messageId: "m1", action: "archive" }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toBe("That mailbox is not connected.");
      }),
    ),
  );

  it.effect("asks for a label name when the action is label", () =>
    withMail(
      new Map([
        ["mail-mailboxes", boxes],
        ["calendar-google-client", client],
      ]),
      (mail) => mail.change({ mailbox: "jake@example.test", messageId: "m1", action: "label" }),
    ).pipe(
      Effect.map((got) => {
        expect(got.ok).toBe(false);
        expect(got.message).toBe("Give a custom label name.");
      }),
    ),
  );

  it.effect("refuses system label names, so label cannot fake trash or sent", () =>
    Effect.forEach(["TRASH", "sent", "Spam", "INBOX", "DRAFT", "CATEGORY_PROMOTIONS"], (label) =>
      withMail(
        new Map([
          ["mail-mailboxes", boxes],
          ["calendar-google-client", client],
        ]),
        (mail) =>
          mail.change({ mailbox: "jake@example.test", messageId: "m1", action: "label", label }),
      ).pipe(
        Effect.map((got) => {
          expect(got.ok).toBe(false);
          expect(got.message).toBe("Give a custom label name.");
        }),
      ),
    ),
  );

  it.effect(
    "stars, unstars, reports spam and restores for the person, in an unconnected mailbox it refuses",
    () =>
      Effect.forEach(["star", "unstar", "spam", "inbox"] as const, (action) =>
        withMail(
          new Map([
            ["mail-mailboxes", boxes],
            ["calendar-google-client", client],
          ]),
          (mail) => mail.change({ mailbox: "other@example.test", messageId: "m1", action }),
        ).pipe(Effect.map((got) => expect(got.message).toBe("That mailbox is not connected."))),
      ),
  );

  it.effect("has one delivery call, named send, for the web client", () =>
    withMail(new Map(), (mail) => Effect.succeed(Object.keys(mail))).pipe(
      Effect.map((names) => expect(names.filter((n) => /send|deliver/i.test(n))).toEqual(["send"])),
    ),
  );

  it.effect("refuses a bad recipient or subject before any network call", () =>
    Effect.forEach(
      [
        [{ to: "" }, "Add at least one recipient."],
        [{ to: "a@b.test\r\nBcc: x@y.test" }, "Use plain addresses, separated by commas."],
        [{ to: "a@b.test", cc: "bad address" }, "Use plain addresses, separated by commas."],
        [{ to: "a@b.test", subject: "hi\nBcc: x@y.test" }, "The subject must be one line."],
      ] as const,
      ([fields, message]) =>
        withMail(
          new Map([
            ["mail-mailboxes", boxes],
            ["calendar-google-client", client],
          ]),
          (mail) =>
            mail.send({ mailbox: "jake@example.test", subject: "Hi", body: "Hello", ...fields }),
        ).pipe(
          Effect.map((got) => {
            expect(got.ok).toBe(false);
            expect(got.message).toBe(message);
          }),
        ),
    ),
  );
});
