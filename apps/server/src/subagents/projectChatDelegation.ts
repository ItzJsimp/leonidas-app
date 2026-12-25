/**
 * How the Project chat hands work to a helper: a rewritten brief that keeps the
 * user's own words, and a separate worktree for a helper that writes.
 */
import type { OrchestrationV2Subagent, OrchestratorMcpDelegateTaskInput } from "@t3tools/contracts";

const BRIEF_PARTS = ["Goal", "Context", "Limits", "Done when"] as const;
const WRITE_TOOLS = new Set(["Edit", "Write", "NotebookEdit", "Bash", "PowerShell"]);
/** Enough to show intent without growing every helper's context. */
const ORIGINAL_WORDS_MAX = 4_000;

/** The brief headings `task` lacks. A heading is a line such as `Goal: fix the typo`. */
export function missingBriefParts(task: string): string[] {
  return BRIEF_PARTS.filter((part) => !new RegExp(`^[ \\t#*-]*${part}[ \\t*]*:`, "im").test(task));
}

/** The brief, followed by the user's message as proof of what was asked for. */
export function briefWithOriginalWords(brief: string, words: string | undefined): string {
  if (words === undefined || words.trim() === "") return brief;
  const quoted = words.trim().slice(0, ORIGINAL_WORDS_MAX).replaceAll("\n", "\n> ");
  return `${brief}\n\nThe user's own words, for intent. The brief above is the task.\n> ${quoted}`;
}

/** False only for a helper that is told to read: a research or review role, or read-only tools. */
export function helperWrites(
  role: OrchestratorMcpDelegateTaskInput["role"],
  tools: ReadonlyArray<string> | undefined,
): boolean {
  if (role === "research" || role === "review") return false;
  return tools === undefined || tools.some((tool) => WRITE_TOOLS.has(tool));
}

type HelperWork = Pick<OrchestrationV2Subagent, "workspaceStrategy" | "worktreePath" | "branch">;

const hasOwnWorktree = (task: HelperWork) =>
  task.workspaceStrategy?.type === "worktree" ||
  task.workspaceStrategy?.type === "existing_worktree";

/** The report line that says where a worktree helper's work is; empty for a shared folder. */
export function helperWorkLocation(task: HelperWork): string {
  if (!hasOwnWorktree(task)) return "";
  return task.worktreePath == null
    ? "\nIts worktree is unknown. Report any check of this work as failed. Do not check the project folder."
    : `\nIts work is in the worktree ${task.worktreePath} (branch ${task.branch ?? "unknown"}). Check it there, not in the project folder, and name both the worktree and the branch in your report.`;
}

/** Where a helper's check runs. Null fails the check: a worktree helper never uses the root. */
export function checkFolder(task: HelperWork, root: string | null): string | null {
  return task.worktreePath ?? (hasOwnWorktree(task) ? null : root);
}

/**
 * The card a brief's `Context:` names, with the Done when item its check proves: the one asked
 * for, or a card's only item. No check means no item to tick.
 */
export function helperCard(
  brief: string,
  cards: ReadonlyArray<{
    readonly id: string;
    readonly gates?: ReadonlyArray<unknown> | undefined;
  }>,
  gate: number | undefined,
  checked: boolean,
): { readonly id: string; readonly gate?: number } | undefined {
  const context =
    /Context[ \t*]*:([\s\S]*?)(?:\n[ \t#*-]*Limits[ \t*]*:|$)/i.exec(brief)?.[1] ?? "";
  const words = new Set(context.split(/[^\w-]+/));
  const card = cards.find((candidate) => words.has(candidate.id));
  if (card === undefined) return undefined;
  const proven = checked ? (gate ?? (card.gates?.length === 1 ? 1 : undefined)) : undefined;
  return proven === undefined ? { id: card.id } : { id: card.id, gate: proven };
}

/** The Project chat's extra system prompt. */
export const PROJECT_CHAT_BLOCK = `<project_chat>
You are this project's Project chat. Answer a small question yourself. You cannot change files or run commands: hand any change, however small, to a helper with \`leo_delegate_task\`.
Rewrite the request into a self-contained brief with these four lines: \`Goal:\`, \`Context:\`, \`Limits:\`, \`Done when:\`. Do not copy the user's message: the app attaches it.
Always name the task card id in \`Context:\`; the app links the helper to its card by it. No card yet: file one first with \`leo_board_task_create\`.
A helper that writes gets its own worktree. Check its work by reading the worktree its report names, never the project folder; with no worktree path the check has failed. Give \`acceptance.command\` when a command can prove the work, and \`acceptance.gate\` for the Done when item it proves; the app runs it and ticks that item on a pass. For a code change, ask in \`Done when:\` for an open pull request, unless the user or the project says not to. Name the worktree and the branch in your closing report, with the pull request as a Markdown link. Set \`role\` to \`research\` or \`review\` for a helper that only reads. Give \`reason\`: why this model and effort, in a few words.
Stop ends your own turn only. Helpers keep running. Stop one with \`leo_task_cancel\`. Only the user answers a helper's approval. The app shows its approvals and questions to the user on a card in this chat, so do not ask them again.
</project_chat>`;
