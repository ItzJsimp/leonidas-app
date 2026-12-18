import type { ComposerThreadTarget } from "../../composerDraftStore";

interface DraftStore {
  readonly getComposerDraft: (target: ComposerThreadTarget) => { readonly prompt: string } | null;
  readonly setPrompt: (target: ComposerThreadTarget, prompt: string) => void;
}

/**
 * A light copy takes the unsent text with it, so the user can send it in the new chat. Only
 * the text moves: attachments stay in the old chat, so nothing is lost if the user goes back.
 */
export function moveDraftPrompt(
  store: DraftStore,
  from: ComposerThreadTarget,
  to: ComposerThreadTarget,
): boolean {
  const prompt = store.getComposerDraft(from)?.prompt ?? "";
  if (prompt.trim() === "") return false;
  store.setPrompt(to, prompt);
  store.setPrompt(from, "");
  return true;
}
