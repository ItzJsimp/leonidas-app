// @effect-diagnostics nodeBuiltinImport:off - the AIOS mirror is one plain file write.
/**
 * Pure helpers for `thread.handoff`: end the provider session, start a fresh one in the same app
 * thread, and seed it with a short brief instead of the full history (ADR-0004).
 */

import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type {
  OrchestrationV2HandoffBrief,
  OrchestrationV2Run,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts";

import { extractiveDigest, renderTurns } from "./ThreadDigest.ts";

export const HANDOFF_BUSY_MESSAGE = "Wait for the reply to finish, then hand off.";

/** Message id prefix of the hidden turn that asks the agent for the brief. */
export const HANDOFF_BRIEF_MESSAGE_PREFIX = "handoff-brief:";
/** Message id prefix of the first turn in the new session. */
export const HANDOFF_TURN_MESSAGE_PREFIX = "handoff-turn:";

const HANDOFF_BRIEF_MAX_WORDS = 2_500;

const HANDOFF_DEEP_NOTES_HEADING = "## Deep notes";
const HANDOFF_DEEP_NOTES_MAX_WORDS = 6_000;

export const HANDOFF_BRIEF_PROMPT = [
  "Write a handoff brief so a fresh session can continue this work. Reply with the brief, then the deep notes.",
  `Write at most ${HANDOFF_BRIEF_MAX_WORDS} words. Use exactly these Markdown headings, in this order:`,
  "## Goal",
  "## Settled decisions",
  "## Current state",
  "## Next steps",
  "## Files",
  "## Open questions",
  "Be specific: paths, commands, branch names and results. Never invent a fact.",
  `After the brief, write a section that starts with the exact line ${HANDOFF_DEEP_NOTES_HEADING}. It holds decisions with their reasons, dead ends, and open doubts. Write at most ${HANDOFF_DEEP_NOTES_MAX_WORDS} words there. The brief itself ends before that line.`,
].join("\n");

export const HANDOFF_FIRST_TURN_TEXT =
  "Verify that git and files match the handoff brief. Then continue with the first next step. If something does not match, say what and stop. To recall earlier sessions of this chat, including reasoning and deep notes, call leo_thread_log_search. When a question asks for a fact the brief does not state, search earlier sessions with leo_thread_log_search before answering, and never guess.";

/** Splits the brief turn's reply at the deep-notes heading. Without the heading, all of it is the brief. */
export function splitBriefReply(reply: string): {
  readonly brief: string;
  readonly deepNotes: string | null;
} {
  const match = new RegExp(`^${HANDOFF_DEEP_NOTES_HEADING}[ \\t]*$`, "m").exec(reply);
  if (match === null) return { brief: reply.trim(), deepNotes: null };
  const notes = reply.slice(match.index + match[0].length).trim();
  return { brief: reply.slice(0, match.index).trim(), deepNotes: notes === "" ? null : notes };
}

/** How often the server checks whether the brief turn finished. */
export const HANDOFF_BRIEF_POLL_MS = 1_000;

/** How long the server waits for the brief turn before it falls back to the digest. */
export const HANDOFF_BRIEF_TIMEOUT_MS = 5 * 60_000;

/**
 * How long a finished brief may sit in a run parked at "waiting" (background work still
 * draining) before the server takes the brief and stops the run.
 */
export const HANDOFF_BRIEF_DRAIN_MS = 10_000;

const ACTIVE_RUN_STATUSES: ReadonlySet<OrchestrationV2Run["status"]> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);

export const hasActiveRun = (projection: Pick<OrchestrationV2ThreadProjection, "runs">): boolean =>
  projection.runs.some((run) => ACTIVE_RUN_STATUSES.has(run.status));

export const isHandoffBriefMessageId = (messageId: string): boolean =>
  messageId.startsWith(HANDOFF_BRIEF_MESSAGE_PREFIX);

export const isHandoffTurnMessageId = (messageId: string): boolean =>
  messageId.startsWith(HANDOFF_TURN_MESSAGE_PREFIX);

/** A brief is about four characters per token. */
const estimateBriefTokens = (text: string): number => Math.round(text.length / 4);

type HandoffProjection = Pick<
  OrchestrationV2ThreadProjection,
  "thread" | "runs" | "providerTurns" | "turnItems" | "messages"
>;

/** The final assistant text of one run, or null when the run said nothing. */
export function finalAssistantText(
  projection: Pick<OrchestrationV2ThreadProjection, "turnItems">,
  runId: OrchestrationV2Run["id"],
): string | null {
  const last = projection.turnItems
    .filter((item) => item.type === "assistant_message" && item.runId === runId)
    .toSorted((left, right) => left.ordinal - right.ordinal)
    .at(-1);
  const text = last?.type === "assistant_message" ? last.text.trim() : "";
  return text === "" ? null : text;
}

export interface HandoffSessionFacts {
  readonly tokensBefore: number;
  readonly turnCount: number;
  /** Epoch ms when the prompt cache of the ended session expires, or null when unknown. */
  readonly cacheExpiresAtMs: number | null;
}

/** Facts about the session the handoff ends: its latest context size, user turns and cache. */
export function sessionFacts(projection: HandoffProjection): HandoffSessionFacts {
  const providerThreadId = projection.thread.activeProviderThreadId;
  const usage = projection.providerTurns
    .filter((turn) => turn.providerThreadId === providerThreadId && turn.tokenUsage !== undefined)
    .map((turn) => turn.tokenUsage!)
    .toSorted((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt))[0];
  const expiry =
    usage?.promptCacheExpiresAt === undefined ? NaN : Date.parse(usage.promptCacheExpiresAt);
  return {
    tokensBefore: usage?.usedTokens ?? 0,
    turnCount: projection.turnItems.filter(
      (item) =>
        item.type === "user_message" &&
        item.providerThreadId === providerThreadId &&
        !isHandoffBriefMessageId(item.messageId),
    ).length,
    cacheExpiresAtMs: Number.isFinite(expiry) ? expiry : null,
  };
}

/** Digest text for the fallback brief: the stored digest, else the extractive digest of the chat. */
export function fallbackBrief(input: {
  readonly digestText: string | null;
  readonly projection: Pick<OrchestrationV2ThreadProjection, "messages">;
}): string {
  if (input.digestText !== null && input.digestText.trim() !== "") return input.digestText.trim();
  return extractiveDigest({
    previous: null,
    newTurns: renderTurns(
      input.projection.messages
        .filter((message) => !isHandoffBriefMessageId(message.id))
        .map((message) => ({ role: message.role, text: message.text })),
    ),
  });
}

export function briefFacts(input: {
  readonly author: OrchestrationV2HandoffBrief["author"];
  readonly text: string;
  readonly session: HandoffSessionFacts;
}): OrchestrationV2HandoffBrief {
  return {
    author: input.author,
    tokensBefore: input.session.tokensBefore,
    briefTokens: estimateBriefTokens(input.text),
    turnCount: input.session.turnCount,
  };
}

/** File name part of a chat title: lowercase words joined by dashes, never empty. */
export const handoffDocSlug = (title: string): string =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "") || "chat";

/**
 * Copies a handoff brief into the user's AIOS as `<aiosRoot>/handoff-docs/<date>-<title>.md`.
 * Rejects on a write error: the caller logs it and goes on, so a mirror never fails a handoff.
 */
export async function writeHandoffDoc(input: {
  readonly aiosRoot: string;
  readonly title: string;
  readonly brief: string;
  readonly now: Date;
}): Promise<string> {
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${input.now.getFullYear()}-${pad(input.now.getMonth() + 1)}-${pad(input.now.getDate())}`;
  const dir = NodePath.join(input.aiosRoot, "handoff-docs");
  const file = NodePath.join(dir, `${day}-${handoffDocSlug(input.title)}.md`);
  await NodeFSP.mkdir(dir, { recursive: true });
  await NodeFSP.writeFile(file, `${input.brief.trim()}\n`, "utf8");
  return file;
}
