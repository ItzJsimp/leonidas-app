import type { TaskBoardRequestAnswer, TaskBoardRequestKind } from "@t3tools/contracts";

import { isOpen, type TaskView } from "./taskBoard.logic";

/** The four kinds of Request, in the order the filter chips show them. */
export const REQUEST_KINDS: ReadonlyArray<TaskBoardRequestKind> = [
  "approval",
  "question",
  "review",
  "manual",
];

export const REQUEST_KIND_LABEL: Readonly<Record<TaskBoardRequestKind, string>> = {
  approval: "Approval",
  question: "Question",
  review: "Review",
  manual: "Manual step",
};

export type RequestFilter = TaskBoardRequestKind | "all";

/** A Request is an open task card that waits for a human answer. Agent run records never are. */
export function isRequest(task: TaskView): boolean {
  return task.request !== undefined && task.kind !== "agent_run" && isOpen(task);
}

/** Every open Request, the one waiting longest first. */
export function requestsOf(tasks: ReadonlyArray<TaskView>): TaskView[] {
  return tasks.filter(isRequest).toSorted((a, b) => a.updatedAt - b.updatedAt);
}

export type RequestCounts = Readonly<Record<RequestFilter, number>>;

export function requestCounts(requests: ReadonlyArray<TaskView>): RequestCounts {
  const counts: Record<RequestFilter, number> = {
    all: requests.length,
    approval: 0,
    question: 0,
    review: 0,
    manual: 0,
  };
  for (const task of requests) {
    if (task.request) counts[task.request] += 1;
  }
  return counts;
}

export function filterRequests(
  requests: ReadonlyArray<TaskView>,
  filter: RequestFilter,
): TaskView[] {
  return filter === "all" ? [...requests] : requests.filter((task) => task.request === filter);
}

export type Claim = { readonly text: string; readonly done: boolean };

const DONE_WHEN_HEADING = /^##[ \t]*Done when[ \t]*$/i;
const CLAIM_LINE = /^[ \t]*-[ \t]*\[([ xX])\][ \t]*(.+?)[ \t]*$/;

/** The claims under `## Done when` in a card body, in file order. */
export function parseClaims(description: string): Claim[] {
  const claims: Claim[] = [];
  let inSection = false;
  for (const line of description.split(/\r?\n/)) {
    if (/^##[ \t]/.test(line)) {
      inSection = DONE_WHEN_HEADING.test(line.trim());
      continue;
    }
    if (!inSection) continue;
    const match = CLAIM_LINE.exec(line);
    if (match) claims.push({ text: match[2]!, done: match[1] !== " " });
  }
  return claims;
}

/** A review has a failed claim when any Done when line is unchecked. */
export function hasFailedClaim(task: TaskView): boolean {
  const claims = parseClaims(task.description);
  if (claims.length > 0) return claims.some((claim) => !claim.done);
  return task.checklist !== undefined && task.checklist.done < task.checklist.total;
}

/** The task text without its Done when section: what the agent asks of the person. */
export function requestBrief(description: string): string {
  const lines: string[] = [];
  let skipping = false;
  for (const line of description.split(/\r?\n/)) {
    if (/^##[ \t]/.test(line)) skipping = DONE_WHEN_HEADING.test(line.trim());
    if (!skipping) lines.push(line);
  }
  return lines.join("\n").trim();
}

export type QuickAction = {
  readonly label: string;
  /** The answer a one-click button sends, or null when the person must open the panel first. */
  readonly answer: TaskBoardRequestAnswer | null;
};

/** The one main action of a row. Only the answers that need no text can be sent in one click. */
export function quickAction(task: TaskView): QuickAction {
  switch (task.request) {
    case "approval":
      return { label: "Approve", answer: { action: "approve" } };
    case "manual":
      return { label: "Mark done", answer: { action: "markDone" } };
    case "review":
      return hasFailedClaim(task)
        ? { label: "Review", answer: null }
        : { label: "Accept", answer: { action: "accept" } };
    default:
      return { label: "Answer", answer: null };
  }
}

/**
 * Checks a typed answer the way the server does, so a button can stay off until the server would
 * take it. Returns the answer to send, or the reason it cannot be sent yet.
 */
export function buildAnswer(
  action: TaskBoardRequestAnswer["action"],
  input: { readonly text: string; readonly failedClaim: boolean },
): { readonly answer: TaskBoardRequestAnswer } | { readonly blocked: string } {
  const text = input.text.trim();
  switch (action) {
    case "approve":
      return { answer: text ? { action, note: text } : { action } };
    case "markDone":
      return { answer: text ? { action, note: text } : { action } };
    case "deny":
    case "sendBack":
      return text ? { answer: { action, note: text } } : { blocked: "Add a note first." };
    case "answer":
      return text ? { answer: { action, text } } : { blocked: "Type an answer first." };
    case "accept":
      if (input.failedClaim && !text) {
        return { blocked: "A claim is not done. Add a reason to accept." };
      }
      return { answer: text ? { action, reason: text } : { action } };
  }
}
