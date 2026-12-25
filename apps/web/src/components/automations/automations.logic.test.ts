import {
  type AutomationEntry,
  EnvironmentId,
  ProjectId,
  ProviderInstanceId,
  type ScheduledTask,
  ScheduledTaskId,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  agentRowId,
  agentRows,
  automationsTargetForScheduledTask,
  environmentForRow,
  filterRows,
  findRow,
  fromEntry,
  groupMarks,
  NOW_X,
  scheduleWords,
  statusOf,
  summarize,
  timeline,
  timelineTicks,
  untilText,
} from "./automations.logic";

const NOW = Date.parse("2026-11-08T04:23:00Z");
const HOUR = 3_600_000;

const entry = (
  patch: Partial<AutomationEntry> & Pick<AutomationEntry, "id" | "kind" | "name">,
): AutomationEntry => ({
  line: "",
  scheduleText: "",
  enabled: true,
  lastRunAt: null,
  lastResult: "ok",
  lastSummary: null,
  nextRunAt: null,
  canRunNow: false,
  ...patch,
});

const rows = [
  fromEntry(
    entry({
      id: "repo-health",
      kind: "watcher",
      name: "Repo health",
      lastResult: "findings",
      schedule: { type: "interval", everyMs: HOUR },
      nextRunAt: new Date(NOW + 58 * 60_000).toISOString(),
    }),
  ),
  fromEntry(
    entry({
      id: "task:AIOS-Daily-Briefing",
      kind: "windows_task",
      name: "AIOS-Daily-Briefing",
      file: "scripts/Briefing.ps1",
      nextRunAt: new Date(NOW + 9 * HOUR).toISOString(),
    }),
  ),
  fromEntry(
    entry({
      id: "task:AIOS-Old",
      kind: "windows_task",
      name: "AIOS-Old",
      enabled: false,
      nextRunAt: new Date(NOW + HOUR).toISOString(),
    }),
  ),
  fromEntry(
    entry({ id: "daemon:7", kind: "daemon", name: "voice.py (PID 7)", lastResult: "running" }),
  ),
  fromEntry(
    entry({ id: "engine-hook:x", kind: "engine_hook", name: "Claude Code PreToolUse: gate.py" }),
  ),
];

describe("automations logic", () => {
  it("says where each kind runs", () => {
    expect(rows.map((row) => row.runsIn)).toEqual([
      "Leonidas app (built in)",
      "Windows Task Scheduler",
      "Windows Task Scheduler",
      "Background process",
      "Claude Code hook",
    ]);
    expect(rows[1]!.what).toBe("scripts/Briefing.ps1");
  });

  it("filters by search, Needs you, Stopped and kind", () => {
    const all = { query: "", show: "all" as const, group: "all" as const };
    expect(filterRows(rows, all)).toHaveLength(5);
    expect(filterRows(rows, { ...all, show: "needs" }).map((row) => row.id)).toEqual([
      "repo-health",
    ]);
    expect(filterRows(rows, { ...all, show: "stopped" }).map((row) => row.id)).toEqual([
      "task:AIOS-Old",
    ]);
    expect(filterRows(rows, { ...all, group: "windows" })).toHaveLength(2);
    expect(filterRows(rows, { ...all, query: "briefing" }).map((row) => row.id)).toEqual([
      "task:AIOS-Daily-Briefing",
    ]);
  });

  it("summarizes, skipping stopped rows for Next up", () => {
    const summary = summarize(rows, NOW);
    expect(summary.needs.map((row) => row.id)).toEqual(["repo-health"]);
    expect(summary.stopped.map((row) => row.id)).toEqual(["task:AIOS-Old"]);
    expect(summary.alwaysOn).toBe(1);
    expect(summary.next?.id).toBe("repo-health");
  });

  it("places runs from 2 hours back to 22 hours ahead, none for stopped rows", () => {
    const lanes = timeline(rows, NOW);
    // Hourly from 58 minutes ahead to the window end, 22 hours ahead.
    expect(lanes.app).toHaveLength(22);
    expect(lanes.app.every((mark) => !mark.past)).toBe(true);
    expect(lanes.windows.map((mark) => mark.id)).toEqual(["task:AIOS-Daily-Briefing"]);
    expect(lanes.windows[0]!.x).toBeCloseTo(11 / 24);
    expect(NOW_X).toBeCloseTo(2 / 24);
  });

  it("draws a last run inside the window as a past mark left of now", () => {
    const ran = fromEntry(
      entry({ id: "w", kind: "watcher", name: "W", lastRunAt: new Date(NOW - HOUR).toISOString() }),
    );
    const [mark] = timeline([ran], NOW).app;
    expect(mark).toMatchObject({ past: true });
    expect(mark!.x).toBeCloseTo(1 / 24);
  });

  it("merges runs 15 minutes apart or less into one dot", () => {
    const mark = (id: string, minutes: number, past = false) => ({
      id,
      name: id,
      at: NOW + minutes * 60_000,
      x: 0,
      past,
    });
    const groups = groupMarks([
      mark("a", 60),
      mark("b", 60),
      mark("c", 70),
      mark("d", 120),
      mark("e", 125, true),
    ]);
    expect(groups.map((group) => group.items.map((item) => item.id))).toEqual([
      ["a", "b", "c"],
      ["d"],
      ["e"],
    ]);
  });

  it("puts ticks on clock hours that divide by 3", () => {
    const ticks = timelineTicks(NOW);
    expect(ticks.length).toBe(8);
    expect(
      ticks.every(
        (tick) => new Date(tick.at).getMinutes() === 0 && new Date(tick.at).getHours() % 3 === 0,
      ),
    ).toBe(true);
  });

  it("puts Stopped above the last result and words schedules in 12-hour time", () => {
    expect(statusOf(rows[2]!).label).toBe("Stopped");
    expect(statusOf(rows[0]!).label).toBe("Needs a look");
    expect(scheduleWords({ type: "fixed_time", timeOfDay: "20:00", weekdays: [1] })).toBe(
      "Mondays at 8:00 PM",
    );
    expect(scheduleWords({ type: "interval", everyMs: 2 * 24 * HOUR })).toBe("Every 2 days");
  });
});

describe("automationsTargetForScheduledTask", () => {
  it("opens the job named by an old link", () => {
    expect(automationsTargetForScheduledTask({ taskId: "t1" })).toEqual({
      to: "/automations",
      search: { id: agentRowId("t1") },
    });
  });

  it("opens the plain page when the link names no job", () => {
    expect(automationsTargetForScheduledTask({})).toEqual({ to: "/automations", search: {} });
  });
});

const HOME = EnvironmentId.make("env-home");
const LAPTOP = EnvironmentId.make("env-laptop");

const job = (id: string, title: string): ScheduledTask => ({
  id: ScheduledTaskId.make(id),
  title,
  prompt: "Summarize the news.",
  enabled: true,
  schedule: { type: "interval", everyMs: HOUR },
  projectId: ProjectId.make("project"),
  threadId: null,
  workspaceStrategy: { type: "worktree", baseRef: "main" },
  modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5.4" },
  runtimeMode: "full-access",
  interactionMode: "default",
  createdBy: "user",
  creationSource: "web",
  createdAt: "2026-09-17T00:00:00.000Z",
  updatedAt: "2026-09-17T00:00:00.000Z",
  nextRunAt: null,
  lastRunAt: null,
  lastRunStatus: "never",
  lastRunError: null,
  runCount: 0,
});

const twoComputers = [
  { environmentId: HOME, label: "Desk", tasks: [job("same", "Morning news")] },
  { environmentId: LAPTOP, label: "Laptop", tasks: [job("same", "Weekly report")] },
];

describe("untilText", () => {
  it("counts minutes and hours in words that agree", () => {
    expect(untilText(NOW + 70 * 60_000, NOW)).toBe("in 1 h 10 min");
    expect(untilText(NOW + 2 * HOUR, NOW)).toBe("in 2 h");
    expect(untilText(NOW + 5 * 60_000, NOW)).toBe("in 5 min");
    expect(untilText(NOW + 10_000, NOW)).toBe("now");
  });
});

describe("agent jobs from every computer", () => {
  it("lists a job on a second computer, even with the same job id", () => {
    const list = agentRows(twoComputers, HOME, true);
    expect(list.map((row) => row.name)).toEqual(["Morning news", "Weekly report"]);
    expect(new Set(list.map((row) => row.id)).size).toBe(2);
  });

  it("keeps the short id for the primary computer and puts the computer in the other id", () => {
    const [home, laptop] = agentRows(twoComputers, HOME, true);
    expect(home!.id).toBe("agent:same");
    expect(laptop!.id).toBe("agent:env-laptop:same");
    expect(agentRowId("same", LAPTOP, HOME)).toBe("agent:env-laptop:same");
    expect(agentRowId("same", HOME, HOME)).toBe("agent:same");
    expect(agentRowId("same")).toBe("agent:same");
  });

  it("sends each action to the computer of the row", () => {
    const [home, laptop] = agentRows(twoComputers, HOME, true);
    expect(environmentForRow(laptop!, HOME)).toBe(LAPTOP);
    expect(environmentForRow(home!, HOME)).toBe(HOME);
    expect(environmentForRow(rows[0]!, HOME)).toBe(HOME);
  });

  it("shows the computer name only when asked", () => {
    expect(agentRows(twoComputers, HOME, true).map((row) => row.computerName)).toEqual([
      "Desk",
      "Laptop",
    ]);
    expect(agentRows(twoComputers.slice(0, 1), HOME, false).map((row) => row.computerName)).toEqual(
      [undefined],
    );
  });

  const only = (patch: Partial<ScheduledTask>) =>
    agentRows(
      [{ environmentId: HOME, label: "Desk", tasks: [{ ...job("one", "Plan"), ...patch }] }],
      HOME,
      false,
    )[0]!;

  it("gives a failed job its reason, without the code lines under it", () => {
    const row = only({ lastRunStatus: "failed", lastRunError: "Not signed in.\n    at run.ts:1" });
    expect(statusOf(row).label).toBe("Failed");
    expect(row.lastSummary).toBe("Not signed in.");
  });

  it("shows a missed run as skipped, not as passed", () => {
    const missed = "Missed the run due Thu 9:16 PM.";
    for (const lastRunStatus of ["succeeded", "never"] as const) {
      const row = only({ lastRunStatus, lastRunError: missed });
      expect(statusOf(row).label).toBe("Skipped");
      expect(row.lastSummary).toBe(missed);
    }
    expect(statusOf(only({ lastRunStatus: "succeeded" })).label).toBe("Passed");
  });

  it("opens a job from an old link with a computer and a job id", () => {
    const list = agentRows(twoComputers, HOME, true);
    const target = automationsTargetForScheduledTask({
      environmentId: "env-laptop",
      taskId: "same",
    });
    expect(target.search.id).toBe("agent:env-laptop:same");
    expect(findRow(list, target.search.id)?.name).toBe("Weekly report");
    const homeTarget = automationsTargetForScheduledTask({
      environmentId: "env-home",
      taskId: "same",
    });
    expect(findRow(list, homeTarget.search.id)?.name).toBe("Morning news");
    expect(findRow(list, "agent:same")?.name).toBe("Morning news");
    expect(findRow(list, "agent:missing")).toBeUndefined();
  });
});
