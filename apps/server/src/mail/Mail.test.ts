import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { ServerSecretStore } from "../auth/ServerSecretStore.ts";
import { ExternalLauncher } from "../process/externalLauncher.ts";
import { layer, Mail } from "./Mail.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const makeLayer = (store: Map<string, string>) =>
  layer.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.mock(ServerSecretStore)({
          get: (name) =>
            Effect.succeed(
              store.has(name) ? Option.some(encoder.encode(store.get(name)!)) : Option.none(),
            ),
          set: (name, value) =>
            Effect.sync(() => {
              store.set(name, decoder.decode(value));
            }),
        }),
        Layer.mock(ExternalLauncher)({}),
      ),
    ),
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
        expect(got.message).toContain("Google sign-in is not set up");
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
});
