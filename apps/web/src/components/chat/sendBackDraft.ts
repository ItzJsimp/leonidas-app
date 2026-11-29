import type { ScopedThreadRef } from "@t3tools/contracts";

import { resolveComposerDraftKey, useComposerDraftStore } from "~/composerDraftStore";

/** Starts the "Sent back: " reply. Text the user already typed stays as it is. */
export function startSendBackDraft(target: ScopedThreadRef): void {
  const drafts = useComposerDraftStore.getState();
  const key = resolveComposerDraftKey(drafts, target);
  if (!key || !drafts.draftsByThreadKey[key]?.prompt) {
    drafts.setPrompt(target, "Sent back: ");
  }
}
