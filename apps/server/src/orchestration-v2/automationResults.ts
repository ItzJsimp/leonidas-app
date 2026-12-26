/**
 * How an automation run reports in the Project chat: the words its helper gets, what counts as
 * nothing to report, and what the chat's agent hears with the user's next message.
 */
import {
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Subagent,
  TurnItemId,
} from "@t3tools/contracts";
import type * as DateTime from "effect/DateTime";

/** The one reply that means a run found no change. */
const NO_CHANGE = "NO_CHANGE";
const LAST_REPORT_CAP = 4_000;
const NEWS_BYTES = 16_000;

const isNews = (task: OrchestrationV2Subagent) =>
  task.scheduledTaskId !== undefined &&
  (task.status === "failed" || (task.status === "completed" && task.result?.trim() !== NO_CHANGE));

/** The helper's task, with the rule for a quiet run and what the chat last heard from it. */
export function automationRunPrompt(
  task: string,
  earlier: ReadonlyArray<OrchestrationV2Subagent>,
): string {
  const last = earlier
    .filter((run) => run.status === "completed" && isNews(run))
    .toSorted(
      (a, b) => Number(a.completedAt?.epochMilliseconds) - Number(b.completedAt?.epochMilliseconds),
    )
    .at(-1)?.result;
  return [
    task,
    `This is a scheduled run, and your reply is the report the user reads. If nothing changed since the last report, reply with exactly ${NO_CHANGE} and nothing else.`,
    ...(last ? [`Last report:\n${last.slice(0, LAST_REPORT_CAP)}`] : []),
  ].join("\n\n");
}

/** The line a finished run adds to the Project chat. Quiet and stopped runs add none. */
export function automationResultItem(
  task: OrchestrationV2Subagent,
  ordinal: number,
  now: DateTime.Utc,
) {
  if (!isNews(task)) return null;
  return {
    id: TurnItemId.make(`turn-item:automation-result:${task.id}`),
    threadId: task.threadId,
    // Outside any run, so no model turn owns or folds it.
    runId: null,
    nodeId: task.id,
    providerThreadId: task.providerThreadId,
    providerTurnId: null,
    nativeItemRef: null,
    parentItemId: null,
    ordinal,
    status: task.status,
    title: task.title,
    startedAt: task.startedAt,
    completedAt: now,
    updatedAt: now,
    type: "subagent" as const,
    subagentId: task.id,
    origin: task.origin,
    driver: task.driver,
    providerInstanceId: task.providerInstanceId,
    childThreadId: task.childThreadId,
    prompt: task.prompt,
    model: task.model,
    result: task.result,
    scheduledTaskId: task.scheduledTaskId,
  };
}

/** A message the user wrote, so its turn can carry the news. A slash command must stay as typed. */
export const carriesAutomationNews = (message: OrchestrationV2ConversationMessage) =>
  message.createdBy === "user" &&
  message.scheduledTaskId === undefined &&
  message.notification === undefined &&
  message.delegatedCompletion === undefined &&
  !message.text.trimStart().startsWith("/");

/** The results that finished since `sinceMillis`, newest first until the space runs out. */
export function automationNews(
  tasks: ReadonlyArray<OrchestrationV2Subagent>,
  sinceMillis: number,
): string {
  let bytes = NEWS_BYTES;
  const reports: Array<string> = [];
  const fresh = tasks
    .filter((task) => isNews(task) && (task.completedAt?.epochMilliseconds ?? 0) >= sinceMillis)
    .toSorted(
      (a, b) => Number(b.completedAt?.epochMilliseconds) - Number(a.completedAt?.epochMilliseconds),
    );
  for (const task of fresh) {
    const report = `${task.title ?? "Automation"}${task.status === "failed" ? " failed" : ""}:\n${task.result ?? ""}`;
    bytes -= Buffer.byteLength(report);
    if (bytes < 0 && reports.length > 0) break;
    reports.unshift(report.slice(0, NEWS_BYTES));
  }
  if (reports.length === 0) return "";
  return `Automation results that arrived since your last reply. The user sees them in this chat.\n\n${reports.join("\n\n")}`;
}
