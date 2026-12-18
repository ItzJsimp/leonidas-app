import { describe, expect, it, vi } from "vite-plus/test";

import type { ComposerThreadTarget } from "../../composerDraftStore";
import { moveDraftPrompt } from "./lightCopyDraft";

const from = { id: "old" } as unknown as ComposerThreadTarget;
const to = { id: "new" } as unknown as ComposerThreadTarget;

describe("moveDraftPrompt", () => {
  it("moves the unsent text to the new chat and clears the old one", () => {
    const setPrompt = vi.fn();
    const moved = moveDraftPrompt(
      { getComposerDraft: () => ({ prompt: "Fix the bug" }), setPrompt },
      from,
      to,
    );
    expect(moved).toBe(true);
    expect(setPrompt.mock.calls).toEqual([
      [to, "Fix the bug"],
      [from, ""],
    ]);
  });

  it("leaves both chats alone when the draft is empty or blank", () => {
    const setPrompt = vi.fn();
    expect(
      moveDraftPrompt({ getComposerDraft: () => ({ prompt: "  " }), setPrompt }, from, to),
    ).toBe(false);
    expect(moveDraftPrompt({ getComposerDraft: () => null, setPrompt }, from, to)).toBe(false);
    expect(setPrompt).not.toHaveBeenCalled();
  });
});
