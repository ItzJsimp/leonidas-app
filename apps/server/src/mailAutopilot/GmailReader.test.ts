import { assert, describe, it } from "@effect/vitest";

import { makeGmailReader } from "./GmailReader.ts";

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64url");

const headers = [
  { name: "From", value: "Sam Example <Sam@Example.test>" },
  { name: "To", value: "jake@example.test" },
  { name: "Subject", value: "Brief for the shoot" },
];

const message = {
  id: "m1",
  threadId: "t1",
  snippet: "Here&#39;s the brief",
  internalDate: "1764720000000",
  labelIds: ["INBOX", "UNREAD"],
  payload: {
    headers,
    mimeType: "multipart/mixed",
    parts: [
      {
        mimeType: "text/html",
        body: { data: b64("<p>Hello <b>Jake</b></p><script>x()</script>") },
      },
      { mimeType: "text/plain", body: { data: b64("Hello Jake") } },
      { mimeType: "application/pdf", filename: "brief.pdf", body: {} },
    ],
  },
};

const make = (calls: string[]) =>
  makeGmailReader({
    getAccessToken: async () => "tok",
    sleep: async () => {},
    fetch: async (url) => {
      calls.push(url);
      const path = new URL(url).pathname;
      const reply = path.endsWith("/messages")
        ? { messages: [{ id: "m1" }], nextPageToken: "next" }
        : path.includes("/threads/")
          ? { id: "t1", messages: [message] }
          : url.includes("format=metadata")
            ? { ...message, payload: { headers } } // Gmail sends no parts in this format.
            : message;
      return { status: 200, text: async () => JSON.stringify(reply) };
    },
  });

describe("GmailReader", () => {
  it("lists the inbox with summaries and a next page token", async () => {
    const calls: string[] = [];
    const got = await make(calls).listMessages({});
    assert.include(calls[0]!, "labelIds=INBOX");
    assert.equal(got.nextPageToken, "next");
    const m = got.messages[0]!;
    assert.equal(m.fromAddress, "sam@example.test");
    assert.equal(m.subject, "Brief for the shoot");
    assert.equal(m.snippet, "Here's the brief");
    assert.isTrue(m.unread);
    assert.isTrue(m.hasAttachment);
    // The list asks for file names, never for bodies.
    const fields = new URL(calls[1]!).searchParams.get("fields")!;
    assert.include(fields, "filename");
    assert.notInclude(fields, "body");
    assert.equal(m.date, "2025-12-03T00:00:00.000Z");
  });

  it("drops invisible padding from a newsletter preview", async () => {
    const padded = { ...message, snippet: "Big news ͏ ‌ ͏   today" };
    const reader = makeGmailReader({
      getAccessToken: async () => "tok",
      sleep: async () => {},
      fetch: async (url) => ({
        status: 200,
        text: async () =>
          JSON.stringify(
            new URL(url).pathname.endsWith("/messages") ? { messages: [{ id: "m1" }] } : padded,
          ),
      }),
    });
    assert.equal((await reader.listMessages({})).messages[0]!.snippet, "Big news today");
  });

  it("searches without forcing the inbox label and caps the page size", async () => {
    const calls: string[] = [];
    await make(calls).listMessages({ query: "from:sam newer_than:7d", limit: 500 });
    assert.notInclude(calls[0]!, "labelIds=");
    assert.include(calls[0]!, "maxResults=50");
    assert.include(calls[0]!, "q=from%3Asam%20newer_than%3A7d");
  });

  it("returns a thread with plain text bodies only", async () => {
    const got = await make([]).getThread("t1");
    assert.equal(got.subject, "Brief for the shoot");
    assert.equal(got.messages[0]!.bodyText, "Hello Jake");
    assert.deepEqual([...got.messages[0]!.attachmentNames], ["brief.pdf"]);
  });

  it("strips html when a message has no plain part", async () => {
    const html = {
      ...message,
      payload: {
        headers,
        mimeType: "text/html",
        body: { data: b64("<p>Hi <b>there</b></p><script>x()</script>") },
      },
    };
    const reader = makeGmailReader({
      getAccessToken: async () => "tok",
      sleep: async () => {},
      fetch: async () => ({
        status: 200,
        text: async () => JSON.stringify({ id: "t1", messages: [html] }),
      }),
    });
    assert.equal((await reader.getThread("t1")).messages[0]!.bodyText, "Hi there");
  });

  it("lists user labels and counted folders with their counts", async () => {
    const reader = makeGmailReader({
      getAccessToken: async () => "tok",
      sleep: async () => {},
      fetch: async (url) => {
        const path = new URL(url).pathname;
        const reply = path.endsWith("/labels")
          ? {
              labels: [
                { id: "INBOX", name: "INBOX", type: "system" },
                { id: "SENT", name: "SENT", type: "system" },
                { id: "CHAT", name: "CHAT", type: "system" },
                { id: "Label_1", name: "Needs reply", type: "user" },
              ],
            }
          : { threadsUnread: 3, threadsTotal: 9 };
        return { status: 200, text: async () => JSON.stringify(reply) };
      },
    });
    const labels = await reader.listLabels();
    assert.deepEqual(
      labels.map((l) => [l.id, l.name, l.kind, l.unread, l.total]),
      [
        ["INBOX", "INBOX", "system", 3, 9],
        ["SENT", "SENT", "system", 3, 9],
        ["Label_1", "Needs reply", "user", 3, 9],
      ],
    );
  });
});
