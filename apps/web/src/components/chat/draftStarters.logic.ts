import type { CalendarEvent, MailSummaryView, TaskBoardTask } from "@t3tools/contracts";

export interface DraftStarter {
  readonly kind: "mail" | "calendar" | "task";
  readonly label: string;
  readonly prompt: string;
}

const EXAMPLES: ReadonlyArray<DraftStarter> = [
  { kind: "calendar", label: "Plan my week", prompt: "Help me plan my week." },
  { kind: "mail", label: "Write a hard email", prompt: "Help me write a hard email." },
  { kind: "task", label: "Turn an idea into steps", prompt: "Turn my idea into clear steps: " },
];

const PRIORITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;

/** One line, short enough for a chip. Mail subjects and event titles come from other people. */
function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 40 ? `${flat.slice(0, 39).trimEnd()}…` : flat;
}

/** Three starts: one from each source that has data, then plain examples in the empty places. */
export function buildDraftStarters(input: {
  readonly mail: ReadonlyArray<MailSummaryView>;
  readonly events: ReadonlyArray<CalendarEvent>;
  readonly tasks: ReadonlyArray<TaskBoardTask>;
  readonly now: number;
}): ReadonlyArray<DraftStarter> {
  const starters: DraftStarter[] = [];

  const mail = input.mail.find((message) => message.unread && message.subject.trim() !== "");
  if (mail) {
    const subject = oneLine(mail.subject);
    const sender = oneLine(mail.fromName || mail.fromAddress);
    starters.push({
      kind: "mail",
      label: `Reply to ${sender.split(" ")[0]}`,
      prompt: `Draft a reply to the email "${subject}" from ${sender}.`,
    });
  }

  const event = input.events
    .filter((item) => !item.allDay && Date.parse(item.start) > input.now && item.title.trim())
    .toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
  if (event) {
    const title = oneLine(event.title);
    starters.push({
      kind: "calendar",
      label: `Prep: ${title}`,
      prompt: `Help me get ready for "${title}".`,
    });
  }

  const task = input.tasks
    .filter(
      (item) =>
        (item.status === "todo" || item.status === "in_progress") && item.kind !== "agent_run",
    )
    .toSorted(
      (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.updatedAt - a.updatedAt,
    )[0];
  if (task) {
    const title = oneLine(task.title);
    starters.push({
      kind: "task",
      label: title,
      prompt: `Help me with my task "${title}".`,
    });
  }

  for (const example of EXAMPLES) {
    if (starters.length >= 3) break;
    if (!starters.some((starter) => starter.kind === example.kind)) starters.push(example);
  }
  return starters;
}
