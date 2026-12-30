import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";
import { type HelpAskResult, WS_METHODS, type WordsAskInput } from "@t3tools/contracts";
import { useEffect } from "react";

import { connectionAtomRuntime } from "~/connection/runtime";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useAtomCommand } from "~/state/use-atom-command";

import { MIN_SCAN_CHARS, parseFoundWords, uncoveredText, wordMatcherFor } from "./wordHelp.logic";
import { useWordHelpStore } from "./wordHelpStore";
import type { WordLevel } from "./words";

const wordsAsk = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:words:ask",
  tag: WS_METHODS.wordsAsk,
});

const MAX_TEXT = 8000;

/** Asks a free AI (local first) about words. Paid models are never called. */
export function useWordsAsk() {
  const primary = usePrimaryEnvironmentId();
  const ask = useAtomCommand(wordsAsk, { reportFailure: false });
  return async (input: WordsAskInput): Promise<HelpAskResult> => {
    const failed = { status: "failed", answer: null } as const;
    if (!primary) return failed;
    const result = await ask({
      environmentId: primary,
      input: { ...input, text: input.text.slice(0, MAX_TEXT) },
    });
    return result._tag === "Success" ? result.value : failed;
  };
}

const PAGE_OPENED_AT = Date.now();
const MAX_SCANS = 2;
/** Scans started per reply. A scan that needs no retry goes straight to the limit. */
const scanCounts = new Map<string, number>();
const scanning = new Set<string>();

const canScan = (id: string) => !scanning.has(id) && (scanCounts.get(id) ?? 0) < MAX_SCANS;

/** Runs one scan at a time per reply. A failed scan may run one more time. */
export async function scanOnce(
  id: string,
  ask: () => Promise<HelpAskResult>,
): Promise<HelpAskResult | null> {
  if (!canScan(id)) return null;
  scanning.add(id);
  scanCounts.set(id, (scanCounts.get(id) ?? 0) + 1);
  const result = await ask();
  if (result.status !== "failed") scanCounts.set(id, MAX_SCANS);
  scanning.delete(id);
  return result;
}

/**
 * True for a finished reply that changed after this page opened. Old replies never scan, so
 * opening a chat costs nothing. The streaming text renders in another row, so the finished row
 * mounts already done: its time, not a streaming change, marks it as new.
 */
export function isNewFinishedReply(
  message: { readonly streaming: boolean; readonly updatedAt: string },
  openedAt = PAGE_OPENED_AT,
): boolean {
  return !message.streaming && Date.parse(message.updatedAt) >= openedAt;
}

/** Scans a new reply, with a local model only, for hard words the list does not cover. Found words are cached on the device. */
export function useWordScan(
  message: {
    readonly id: string;
    readonly text: string;
    readonly streaming: boolean;
    readonly updatedAt: string;
  },
  level: WordLevel | null,
) {
  const ask = useWordsAsk();
  const { id, text, streaming, updatedAt } = message;
  useEffect(() => {
    if (level === null || !canScan(id) || !isNewFinishedReply({ streaming, updatedAt })) return;
    const rest = uncoveredText(text, wordMatcherFor(level, useWordHelpStore.getState().found));
    if (rest.length < MIN_SCAN_CHARS) {
      scanCounts.set(id, MAX_SCANS);
      return;
    }
    void scanOnce(id, () => ask({ kind: "scan", level, term: "", text: rest })).then((result) => {
      if (result?.status !== "answered" || !result.answer) return;
      const { found, addFound } = useWordHelpStore.getState();
      addFound(parseFoundWords(result.answer, level, wordMatcherFor(level, found)));
    });
  }, [ask, id, level, streaming, text, updatedAt]);
}
