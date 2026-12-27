import type { CalendarEvent, MailSummaryView, TaskBoardTask } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { buildDraftStarters } from "./draftStarters.logic";

const now = Date.parse("2026-12-26T12:00:00Z");
const labels = (input: Partial<Parameters<typeof buildDraftStarters>[0]>) =>
  buildDraftStarters({ mail: [], events: [], tasks: [], now, ...input }).map((s) => s.label);

describe("buildDraftStarters", () => {
  it("shows 3 plain examples with no data", () => {
    expect(labels({})).toEqual(["Plan my week", "Write a hard email", "Turn an idea into steps"]);
  });

  it("uses a mail subject, the next event and the top open task", () => {
    expect(
      labels({
        mail: [
          { unread: false, subject: "Old news" },
          { unread: true, subject: "Invoice\n42", fromName: "Dana" },
        ] as MailSummaryView[],
        events: [
          { title: "Past call", start: "2026-12-26T09:00:00Z", allDay: false },
          { title: "Pricing call", start: "2026-12-27T17:00:00Z", allDay: false },
        ] as CalendarEvent[],
        tasks: [
          { title: "Done one", status: "done", priority: "critical", updatedAt: 3 },
          { title: "Low one", status: "todo", priority: "low", updatedAt: 2 },
          { title: "Pricing page", status: "todo", priority: "high", updatedAt: 1 },
        ] as TaskBoardTask[],
      }),
    ).toEqual(["Reply: Invoice 42", "Prepare: Pricing call", "Work on: Pricing page"]);
  });

  it("fills only the empty places with examples", () => {
    expect(
      labels({
        tasks: [
          { title: "Pricing page", status: "todo", priority: "high", updatedAt: 1 },
        ] as TaskBoardTask[],
      }),
    ).toEqual(["Work on: Pricing page", "Plan my week", "Write a hard email"]);
  });
});
