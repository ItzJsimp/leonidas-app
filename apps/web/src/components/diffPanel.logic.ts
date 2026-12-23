export type DiffPanelScope = "branch" | "unstaged" | "turn";

/** What an empty Changes panel says. Only a reply can point the reader at another reply. */
export function diffEmptyMessage(input: {
  readonly scope: DiffPanelScope;
  readonly baseRef: string | null;
  readonly replyCount: number;
}): string {
  if (input.scope === "unstaged") return "No uncommitted changes.";
  if (input.scope === "turn") {
    return input.replyCount > 1
      ? "This reply changed no files. Choose another reply to see its changes."
      : "This reply changed no files.";
  }
  return input.baseRef === null
    ? "No changes on this branch."
    : `No changes compared with ${input.baseRef}.`;
}
