// @effect-diagnostics nodeBuiltinImport:off - the index is a real encrypted file in a temp folder.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { assert, describe, it } from "@effect/vitest";

import { makeGmailReader } from "../mailAutopilot/GmailReader.ts";
import { readSnapshot, syncInbox, writeSnapshot } from "./mailIndex.ts";

const meta = (id: string) => ({
  id,
  threadId: `t-${id}`,
  snippet: "preview",
  internalDate: "1764720000000",
  labelIds: ["INBOX"],
  payload: { headers: [{ name: "Subject", value: `Subject ${id}` }] },
});

/** A mailbox of 50 messages. `arrive` adds one and records it in history. */
const mailbox = () => {
  let ids = Array.from({ length: 50 }, (_, i) => `m${i}`);
  let historyId = 1;
  let changes: string[] = [];
  let expired = false;
  const calls: string[] = [];
  const reader = makeGmailReader({
    getAccessToken: async () => "tok",
    sleep: async () => {},
    fetch: async (url) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path.endsWith("/history") && expired) return { status: 404, text: async () => "{}" };
      const reply = path.endsWith("/profile")
        ? { historyId: String(historyId) }
        : path.endsWith("/history")
          ? {
              historyId: String(historyId),
              history: changes.map((id) => ({ messages: [{ id, threadId: `t-${id}` }] })),
            }
          : path.endsWith("/messages")
            ? { messages: ids.map((id) => ({ id })) }
            : meta(path.split("/").at(-1)!);
      return { status: 200, text: async () => JSON.stringify(reply) };
    },
  });
  return {
    reader,
    calls,
    arrive: (id: string) => {
      ids = [id, ...ids.slice(0, 49)];
      historyId++;
      changes = [id];
    },
    expire: () => {
      expired = true;
    },
  };
};

describe("syncInbox", () => {
  it("costs one request when nothing changed and three when one mail arrives", async () => {
    const box = mailbox();
    const first = await syncInbox(box.reader, null);
    assert.equal(first.snapshot.messages.length, 50);
    assert.equal(box.calls.length, 52);

    box.calls.length = 0;
    const same = await syncInbox(box.reader, first.snapshot);
    assert.equal(box.calls.length, 1);
    assert.equal(same.changedThreads?.size, 0);

    box.arrive("new");
    box.calls.length = 0;
    const next = await syncInbox(box.reader, same.snapshot);
    assert.equal(box.calls.length, 3);
    assert.equal(next.snapshot.messages[0]!.id, "new");
    assert.deepEqual([...next.changedThreads!], ["t-new"]);
  });

  it("reads the inbox again when Gmail dropped the history", async () => {
    const box = mailbox();
    const first = await syncInbox(box.reader, null);
    box.expire();
    const again = await syncInbox(box.reader, first.snapshot);
    assert.equal(again.snapshot.messages.length, 50);
    assert.isNull(again.changedThreads);
  });

  it("keeps the index encrypted and ignores a file under another key", async () => {
    const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "mail-index-"));
    const snapshot = (await syncInbox(mailbox().reader, null)).snapshot;
    const key = new Uint8Array(32).fill(1);
    await writeSnapshot(dir, key, "jake@example.test", snapshot);
    const [file] = await NodeFSP.readdir(dir);
    const bytes = await NodeFSP.readFile(NodePath.join(dir, file!), "latin1");
    assert.notInclude(bytes, "Subject m0");
    assert.deepEqual(await readSnapshot(dir, key, "jake@example.test"), snapshot);
    assert.isNull(await readSnapshot(dir, new Uint8Array(32).fill(2), "jake@example.test"));
    await NodeFSP.rm(dir, { recursive: true, force: true });
  });

  it("reads an index from before the attachment fix as no index", async () => {
    const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "mail-index-"));
    const key = new Uint8Array(32).fill(1);
    const old = { ...(await syncInbox(mailbox().reader, null)).snapshot, version: 1 };
    await writeSnapshot(dir, key, "jake@example.test", old);
    assert.isNull(await readSnapshot(dir, key, "jake@example.test"));
    await NodeFSP.rm(dir, { recursive: true, force: true });
  });
});
