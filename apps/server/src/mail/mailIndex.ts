// @effect-diagnostics nodeBuiltinImport:off - promise based file and cipher calls for one small local file.
/**
 * The local copy of each inbox's first page. It opens the Mail tab with no network call and then
 * asks Gmail only for what changed. Headers and previews only, encrypted at rest (ADR-0104).
 * Bodies stay in memory.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type { MailSummary, MailThread } from "@t3tools/mail-autopilot";

import type { GmailReader } from "../mailAutopilot/GmailReader.ts";

export const INBOX_PAGE = 50;

export interface InboxSnapshot {
  readonly historyId: string;
  readonly messages: readonly MailSummary[];
  readonly nextPageToken: string | null;
}

/**
 * Brings the snapshot up to date. Nothing new costs one request. `changedThreads` is null when the
 * whole inbox was read again, so every cached thread is suspect.
 */
export const syncInbox = async (
  reader: GmailReader,
  prior: InboxSnapshot | null,
): Promise<{
  readonly snapshot: InboxSnapshot;
  readonly changedThreads: ReadonlySet<string> | null;
}> => {
  const delta = prior ? await reader.changesSince(prior.historyId) : null;
  if (prior && delta) {
    if (delta.messageIds.size === 0) {
      return {
        snapshot: { ...prior, historyId: delta.historyId },
        changedThreads: delta.threadIds,
      };
    }
    const known = new Map(
      prior.messages.filter((m) => !delta.messageIds.has(m.id)).map((m) => [m.id, m]),
    );
    const page = await reader.listMessages({ limit: INBOX_PAGE }, known);
    return {
      snapshot: { ...page, historyId: delta.historyId },
      changedThreads: delta.threadIds,
    };
  }
  // The id is read before the list, so a mail that lands in between shows up on the next sync.
  const historyId = await reader.currentHistoryId();
  const page = await reader.listMessages({ limit: INBOX_PAGE });
  return { snapshot: { ...page, historyId }, changedThreads: null };
};

/** Raise it when a saved summary field was wrong, so old files are read from Gmail again. */
const INDEX_VERSION = 2;
const IV_BYTES = 12;
const TAG_BYTES = 16;

const fileFor = (dir: string, mailbox: string): string =>
  NodePath.join(dir, `${NodeCrypto.createHash("sha256").update(mailbox).digest("hex")}.idx`);

/** A missing, damaged or foreign file reads as no index, and the next sync writes a new one. */
export const readSnapshot = async (
  dir: string,
  key: Uint8Array,
  mailbox: string,
): Promise<InboxSnapshot | null> => {
  try {
    const file = await NodeFSP.readFile(fileFor(dir, mailbox));
    const cipher = NodeCrypto.createDecipheriv("aes-256-gcm", key, file.subarray(0, IV_BYTES));
    cipher.setAuthTag(file.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    const json = Buffer.concat([
      cipher.update(file.subarray(IV_BYTES + TAG_BYTES)),
      cipher.final(),
    ]).toString("utf8");
    const { version, ...snapshot } = JSON.parse(json) as InboxSnapshot & { version?: number };
    return version === INDEX_VERSION ? snapshot : null;
  } catch {
    return null;
  }
};

export const writeSnapshot = async (
  dir: string,
  key: Uint8Array,
  mailbox: string,
  snapshot: InboxSnapshot,
): Promise<void> => {
  const iv = NodeCrypto.randomBytes(IV_BYTES);
  const cipher = NodeCrypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([
    cipher.update(JSON.stringify({ version: INDEX_VERSION, ...snapshot }), "utf8"),
    cipher.final(),
  ]);
  const target = fileFor(dir, mailbox);
  await NodeFSP.mkdir(dir, { recursive: true });
  await NodeFSP.writeFile(`${target}.tmp`, Buffer.concat([iv, cipher.getAuthTag(), body]));
  await NodeFSP.rename(`${target}.tmp`, target);
};

export const removeSnapshot = (dir: string, mailbox: string): Promise<void> =>
  NodeFSP.rm(fileFor(dir, mailbox), { force: true });

/** About 30 million characters of bodies, oldest out first. */
const MAX_CACHED_CHARS = 30_000_000;

export const makeThreadCache = (maxChars: number = MAX_CACHED_CHARS) => {
  const entries = new Map<string, { thread: MailThread; size: number }>();
  let total = 0;
  const drop = (id: string) => {
    const entry = entries.get(id);
    if (!entry) return;
    total -= entry.size;
    entries.delete(id);
  };
  return {
    get: (id: string): MailThread | undefined => entries.get(id)?.thread,
    set: (thread: MailThread) => {
      drop(thread.id);
      const size = thread.messages.reduce(
        (sum, m) => sum + m.bodyText.length + (m.bodyHtml?.length ?? 0),
        0,
      );
      entries.set(thread.id, { thread, size });
      total += size;
      for (const id of entries.keys()) {
        if (total <= maxChars) break;
        drop(id);
      }
    },
    drop,
    clear: () => {
      entries.clear();
      total = 0;
    },
  };
};
