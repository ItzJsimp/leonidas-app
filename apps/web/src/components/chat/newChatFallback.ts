import type { ModelSelection, ServerProvider, ServerProviderUsageWindow } from "@t3tools/contracts";

import type { DraftId } from "../../composerDraftStore";
import {
  deriveProviderInstanceEntries,
  isProviderInstancePickerReady,
  resolveDefaultProviderModelSelection,
} from "../../providerInstances";
import { isProviderUsageWindowExhausted } from "./providerFailover";
import { windowsForModel } from "./quotaPreflight";

export interface NewChatFallback {
  /** The model the new chat would use with usage left. */
  readonly usual: ModelSelection;
  readonly fallback: ModelSelection;
  /** When the usual model works again. Null when its AI service does not say. */
  readonly resetsAt: string | null;
}

function usedUpWindow(
  provider: ServerProvider | undefined,
  model: string,
  nowMs: number,
): ServerProviderUsageWindow | undefined {
  const usedUp = windowsForModel(provider?.usageLimits?.windows ?? [], model).filter((window) =>
    isProviderUsageWindowExhausted(window, nowMs),
  );
  // Every full window must reset, so the last one decides.
  return usedUp.toSorted((left, right) =>
    (right.resetsAt ?? "9").localeCompare(left.resetsAt ?? "9"),
  )[0];
}

/** The fallback for a new chat, or null while its usual model has usage left. */
export function resolveNewChatFallback(input: {
  readonly usual: ModelSelection | null;
  readonly fallback: ModelSelection | null;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly nowMs: number;
}): NewChatFallback | null {
  const { fallback, providers, nowMs } = input;
  if (fallback === null) return null;
  const usual = resolveDefaultProviderModelSelection(providers, input.usual);
  if (usual === null) return null;
  const find = (selection: ModelSelection) =>
    providers.find((provider) => provider.instanceId === selection.instanceId);
  const usedUp = usedUpWindow(find(usual), usual.model, nowMs);
  if (usedUp === undefined || usedUpWindow(find(fallback), fallback.model, nowMs)) return null;
  const ready = deriveProviderInstanceEntries(providers).some(
    (entry) => entry.instanceId === fallback.instanceId && isProviderInstancePickerReady(entry),
  );
  return ready ? { usual, fallback, resetsAt: usedUp.resetsAt ?? null } : null;
}

// The draft store keeps the chosen model only, so the notice needs the reason from here. A reload
// drops the notice and keeps the model.
const fallbackByDraft = new Map<DraftId, NewChatFallback>();

export function rememberNewChatFallback(draftId: DraftId, value: NewChatFallback | null): void {
  if (value) fallbackByDraft.set(draftId, value);
  else fallbackByDraft.delete(draftId);
}

export function newChatFallbackOf(draftId: DraftId | null): NewChatFallback | null {
  return draftId === null ? null : (fallbackByDraft.get(draftId) ?? null);
}
