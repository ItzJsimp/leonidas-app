import { describe, expect, it } from "@effect/vitest";
import { EnvironmentId, MailChangeAction, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import { McpSchema, McpServer } from "effect/ai";

import * as Mail from "#server/mail/Mail.ts";
import * as McpHttpServer from "../../McpHttpServer.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import { liveThreadsLayer } from "../../McpToolAccess.testkit.ts";
import * as MailHandlers from "./handlers.ts";
import { MailToolkit } from "./tools.ts";

const threadId = ThreadId.make("thread:mail");
const scope: McpInvocationContext.McpInvocationScope = {
  environmentId: EnvironmentId.make("environment"),
  requestNamespace: `provider:${threadId}`,
  thread: {
    threadId,
    providerSessionId: `provider:${threadId}`,
    providerInstanceId: ProviderInstanceId.make("codex"),
  },
  client: undefined,
  capabilities: new Set(["orchestration"]),
  issuedAt: 0,
};

const mcpClient = McpSchema.McpServerClient.of({
  clientId: 1,
  protocolVersion: "2025-06-18",
  clientCapabilities: {},
  clientInfo: { name: "mcp-test", version: "1" },
  initializePayload: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "mcp-test", version: "1" },
  },
  getClient: Effect.die("unused"),
});

/** A fake Mail service that records what the tools asked for. */
const fakeMail = (addresses: ReadonlyArray<string>, seen: Ref.Ref<ReadonlyArray<string>>) =>
  Layer.mock(Mail.Mail)({
    mailboxes: Effect.succeed({
      mailboxes: addresses.map((address) => ({ address })),
      agentAccess: true,
    }),
    list: (input) =>
      Ref.update(seen, (all) => [...all, `list:${input.mailbox}:${input.query ?? ""}`]).pipe(
        Effect.as({ ok: true, message: "", messages: [], nextPageToken: null }),
      ),
    thread: (input) =>
      Ref.update(seen, (all) => [...all, `thread:${input.mailbox}:${input.threadId}`]).pipe(
        Effect.as({ ok: true, message: "" }),
      ),
    change: (input) =>
      Ref.update(seen, (all) => [
        ...all,
        `change:${input.mailbox}:${input.messageId}:${input.action}`,
      ]).pipe(Effect.as({ ok: true, message: "Done." })),
    createDraft: (input) =>
      Ref.update(seen, (all) => [...all, `draft:${input.mailbox}:${input.threadId}`]).pipe(
        Effect.as({ ok: true, message: "Draft saved.", draftId: "d1" }),
      ),
  });

const server = (addresses: ReadonlyArray<string>, seen: Ref.Ref<ReadonlyArray<string>>) =>
  McpHttpServer.toolkitRegistration(MailToolkit, MailHandlers.layer).pipe(
    Layer.provideMerge(McpServer.McpServer.layer),
    Layer.provideMerge(liveThreadsLayer),
    Layer.provideMerge(fakeMail(addresses, seen)),
  );

const call = (name: string, args: Record<string, unknown>) =>
  McpServer.McpServer.pipe(
    Effect.flatMap((mcp) => mcp.callTool({ name, arguments: args })),
    Effect.map(({ content, isError }) => ({
      isError: isError === true,
      json: JSON.parse(content.map((part) => (part.type === "text" ? part.text : "")).join("")),
    })),
    Effect.provideService(McpInvocationContext.McpInvocationContext, scope),
    Effect.provideService(McpSchema.McpServerClient, mcpClient),
  );

const run = <A, E>(
  addresses: ReadonlyArray<string>,
  use: (seen: Ref.Ref<ReadonlyArray<string>>) => Effect.Effect<A, E, McpServer.McpServer>,
) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make<ReadonlyArray<string>>([]);
    return yield* use(seen).pipe(Effect.provide(server(addresses, seen)));
  });

describe("mail tool kit", () => {
  it("has no tool that sends or deletes for good (Draft only)", () => {
    const names = Object.keys(MailToolkit.tools).toSorted();
    expect(names).toEqual([
      "leo_mail_change",
      "leo_mail_draft",
      "leo_mail_list",
      "leo_mail_thread",
    ]);
    expect(names.filter((name) => /send|deliver|delete|purge/i.test(name))).toEqual([]);
  });

  it("offers no change action that deletes for good or sends", () => {
    expect(MailChangeAction.literals).toEqual([
      "read",
      "unread",
      "archive",
      "trash",
      "label",
      "unlabel",
    ]);
  });

  it.effect("uses the only connected mailbox when none is named", () =>
    run(["jake@example.test"], (seen) =>
      Effect.gen(function* () {
        const listed = yield* call("leo_mail_list", { query: "from:sam" });
        expect(listed.isError).toBe(false);
        expect(listed.json.mailbox).toBe("jake@example.test");
        const changed = yield* call("leo_mail_change", { messageId: "m1", action: "archive" });
        expect(changed.json.ok).toBe(true);
        const drafted = yield* call("leo_mail_draft", {
          threadId: "t1",
          to: "sam@example.test",
          subject: "Re: Hi",
          body: "Thanks.",
        });
        expect(drafted.json.draftId).toBe("d1");
        expect(yield* Ref.get(seen)).toEqual([
          "list:jake@example.test:from:sam",
          "change:jake@example.test:m1:archive",
          "draft:jake@example.test:t1",
        ]);
      }),
    ),
  );

  it.effect("asks the agent to pick when several mailboxes are connected", () =>
    run(["a@example.test", "b@example.test"], (seen) =>
      Effect.gen(function* () {
        const got = yield* call("leo_mail_thread", { threadId: "t1" });
        expect(JSON.stringify(got.json)).toContain("Several mailboxes are connected");
        expect(JSON.stringify(got.json)).toContain("b@example.test");
        expect(yield* Ref.get(seen)).toEqual([]);
      }),
    ),
  );

  it.effect("passes a named mailbox through", () =>
    run(["a@example.test", "b@example.test"], (seen) =>
      Effect.gen(function* () {
        yield* call("leo_mail_thread", { mailbox: "b@example.test", threadId: "t9" });
        expect(yield* Ref.get(seen)).toEqual(["thread:b@example.test:t9"]);
      }),
    ),
  );

  it.effect("says so when no mailbox is connected", () =>
    run([], () =>
      Effect.gen(function* () {
        const got = yield* call("leo_mail_list", {});
        expect(JSON.stringify(got.json)).toContain("No mailbox is connected");
      }),
    ),
  );
});
