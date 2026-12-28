// @effect-diagnostics nodeBuiltinImport:off - the source scan reads the server folders with plain fs.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { assert, describe, it } from "@effect/vitest";
import { ProviderError } from "@t3tools/mail-autopilot";

import { MailToolkit } from "../mcp/toolkits/mail/tools.ts";
import {
  assertOutgoing,
  buildRawMessage,
  makeMailSender,
  parseRecipients,
  type OutgoingMessage,
} from "./mailSend.ts";

const base: OutgoingMessage = { to: "pat@harbor.example", subject: "Rates", body: "Hello" };

const decode = (raw: string) => Buffer.from(raw, "base64url").toString("utf8");

const codeOf = (run: () => unknown): string | undefined => {
  try {
    run();
  } catch (err) {
    return err instanceof ProviderError ? err.code : "other";
  }
  return undefined;
};

describe("outgoing message checks", () => {
  it("accepts plain addresses, one or several", () => {
    assert.deepEqual(parseRecipients("a@b.test, c@d.example", "to"), ["a@b.test", "c@d.example"]);
    assert.deepEqual(parseRecipients("", "cc"), []);
  });

  it.each([
    ["to with a line break", { ...base, to: "a@b.test\r\nBcc: x@y.test" }],
    ["to with a bare line feed", { ...base, to: "a@b.test\nBcc: x@y.test" }],
    ["to with a name and brackets", { ...base, to: "Pat <a@b.test>" }],
    ["to with a space", { ...base, to: "a b@c.test" }],
    ["empty to", { ...base, to: " " }],
    ["cc with a line break", { ...base, cc: "a@b.test\r\nX: y" }],
    ["cc with a semicolon", { ...base, cc: "a@b.test; c@d.test" }],
    ["subject with a line break", { ...base, subject: "Hi\r\nBcc: x@y.test" }],
    ["subject with a line separator", { ...base, subject: "Hi\u2028Bcc: x@y.test" }],
    ["reply id with a space", { ...base, inReplyTo: "<a b@c>" }],
    ["references with a break", { ...base, references: "<a@b>\r\nX: y" }],
    ["thread id with a slash", { ...base, threadId: "../x" }],
  ])("refuses %s", (_name, message) => {
    assert.equal(
      codeOf(() => assertOutgoing(message)),
      "invalid",
    );
  });
});

describe("raw message", () => {
  it("builds To, Cc, an encoded subject and a base64 body", () => {
    const text = decode(
      buildRawMessage({ ...base, cc: "x@y.test", subject: "Café rates", body: "Hi\n\nBye" }),
    );
    const [head = "", body = ""] = text.split("\r\n\r\n");
    assert.include(head, "To: pat@harbor.example");
    assert.include(head, "Cc: x@y.test");
    assert.match(head, /Subject: =\?UTF-8\?B\?/);
    assert.notInclude(head, "Bcc");
    assert.equal(Buffer.from(body.replaceAll("\r\n", ""), "base64").toString("utf8"), "Hi\n\nBye");
  });

  it("points a reply at the message it answers and keeps the chain", () => {
    const text = decode(
      buildRawMessage({ ...base, inReplyTo: "<b@x>", references: "<a@x>", threadId: "t1" }),
    );
    assert.include(text, "In-Reply-To: <b@x>");
    assert.include(text, "References: <a@x> <b@x>");
  });
});

describe("sender", () => {
  const make = (status = 200) => {
    const calls: { url: string; method: string; body: string | undefined }[] = [];
    const sender = makeMailSender({
      getAccessToken: async () => "tok",
      sleep: async () => {},
      fetch: async (url, init) => {
        calls.push({ url, method: init.method, body: init.body });
        return { status, text: async () => "{}" };
      },
    });
    return { sender, calls };
  };

  it("posts once to the one delivery route with the thread id", async () => {
    const { sender, calls } = make();
    await sender.deliver({ ...base, threadId: "t1" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.method, "POST");
    assert.equal(calls[0]?.url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    assert.equal(JSON.parse(calls[0]?.body ?? "{}").threadId, "t1");
  });

  it("does not retry a server error, so one message is never sent twice", async () => {
    const { sender, calls } = make(500);
    const err = await sender.deliver(base).catch((e: unknown) => e);
    assert.instanceOf(err, ProviderError);
    assert.equal(calls.length, 1);
  });

  it("refuses an unsafe message before any call", async () => {
    const { sender, calls } = make();
    const err = await sender.deliver({ ...base, to: "a@b.test\r\nBcc: x@y.test" }).catch((e) => e);
    assert.instanceOf(err, ProviderError);
    assert.equal(calls.length, 0);
  });
});

/** Every non-test source file under a folder of apps/server/src. */
const sources = (dir: string): string[] =>
  NodeFS.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = NodePath.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });

describe("no agent can reach send", () => {
  const root = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");

  it("exposes no tool whose name sends, forwards or delivers", () => {
    const names = Object.keys(MailToolkit.tools);
    assert.isAbove(names.length, 3);
    for (const name of names) assert.notMatch(name, /send|forward|deliver/i);
  });

  it("lets only Mail.ts import the sender", () => {
    const importers = sources(root).filter((f) =>
      /from "[^"]*mailSend(\.ts)?"/.test(NodeFS.readFileSync(f, "utf8")),
    );
    assert.deepEqual(
      importers.map((f) => NodePath.relative(root, f).replaceAll("\\", "/")),
      ["mail/Mail.ts"],
    );
  });

  it("keeps every call to the service's send out of the MCP tools and the autopilot", () => {
    const files = [
      ...sources(NodePath.join(root, "mcp")),
      ...sources(NodePath.join(root, "mailAutopilot")),
    ];
    assert.isAbove(files.length, 10);
    for (const f of files) {
      assert.notMatch(NodeFS.readFileSync(f, "utf8"), /\bmail\.send\b|\.send\(\{|mailSend/, f);
    }
  });

  it("calls Mail.send from the web socket handlers alone", () => {
    const callers = sources(root).filter((f) =>
      /\bmail\.send\(/.test(NodeFS.readFileSync(f, "utf8")),
    );
    assert.deepEqual(
      callers.map((f) => NodePath.relative(root, f).replaceAll("\\", "/")),
      ["mail/mailRpcHandlers.ts"],
    );
  });
});

describe("reactions", () => {
  const reply = { ...base, subject: "Re: Rates", inReplyTo: "<m1@harbor.example>" };

  it("builds Gmail's reaction part with text and HTML for other apps", () => {
    const raw = decode(buildRawMessage({ ...reply, reaction: "👍" }));
    assert.include(raw, 'Content-Type: multipart/alternative; boundary="leonidas-reaction"');
    assert.include(raw, "Content-Type: text/vnd.google.email-reaction+json; charset=UTF-8");
    assert.include(raw, Buffer.from('{"version":1,"emoji":"👍"}').toString("base64"));
    assert.include(raw, "In-Reply-To: <m1@harbor.example>");
  });

  it("refuses text, header tricks and a reaction with no message to answer", () => {
    assert.equal(
      codeOf(() => assertOutgoing({ ...reply, reaction: "nice" })),
      "invalid",
    );
    assert.equal(
      codeOf(() => assertOutgoing({ ...reply, reaction: "👍\r\nBcc: x@y.test" })),
      "invalid",
    );
    assert.equal(
      codeOf(() => assertOutgoing({ ...base, reaction: "👍" })),
      "invalid",
    );
    assert.equal(
      codeOf(() => assertOutgoing({ ...reply, reaction: "👍🏽" })),
      undefined,
    );
  });
});
